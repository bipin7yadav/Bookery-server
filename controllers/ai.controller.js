const mongoose = require("mongoose");
const { Product } = require("../models/product.model");
const User = require("../models/user.model");
const {
	hasAiKey,
	generateJson,
	embedText,
	cosineSimilarity,
	averageVectors,
	extractPriceLimit,
	scoreBookByQuery,
	buildLocalInsights,
} = require("../services/ai.service");

const stripEmbedding = (book) => {
	const { embedding, ...rest } = book;
	return rest;
};

const recommendBooksHandler = async (req, res) => {
	const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
	const requestedMaxPrice =
		req.body?.maxPrice !== undefined && req.body?.maxPrice !== ""
			? Number(req.body.maxPrice)
			: null;
	const genre = typeof req.body?.genre === "string" ? req.body.genre.trim() : "";

	if (!query || query.length > 500) {
		return res.status(400).json({
			message: "Please provide a search prompt between 1 and 500 characters.",
		});
	}

	const maxPrice =
		requestedMaxPrice && !Number.isNaN(requestedMaxPrice)
			? requestedMaxPrice
			: extractPriceLimit(query);

	try {
		const allBooks = await Product.find({ inStock: true }).lean();
		if (!allBooks.length) {
			return res.status(200).json({
				message: "No books are currently available in the catalog.",
				mode: "fallback",
				recommendations: [],
			});
		}

		// Pre-filter and rank candidates locally so we send only real, relevant books to the LLM
		const ranked = allBooks
			.map((book) => ({
				book,
				score: scoreBookByQuery(book, query, {
					maxPrice: maxPrice ?? undefined,
					genre: genre || undefined,
				}),
			}))
			.filter((entry) => entry.score >= 0)
			.sort((a, b) => b.score - a.score);

		const pool = (ranked.length ? ranked : allBooks.map((book) => ({ book, score: 0 }))).slice(
			0,
			15
		);
		const bookById = new Map(pool.map(({ book }) => [String(book._id), book]));

		if (hasAiKey()) {
			try {
				const catalogSummary = pool.map(({ book }) => ({
					id: String(book._id),
					title: book.title,
					author: book.author,
					genres: book.genres,
					tags: book.tags || [],
					price: book.discountPrice,
					rating: book.totalStars,
					description: String(book.description || "").slice(0, 220),
				}));

				const aiResult = await generateJson({
					systemPrompt:
						"You are Booknook's helpful book concierge. Recommend up to 4 books strictly from the provided catalog JSON. Never invent book titles or IDs. Return JSON: {\"message\": \"short friendly 1-2 sentence reply\", \"picks\": [{\"id\": \"exact catalog id\", \"reason\": \"concise 1 sentence reason why it fits\"}]}.",
					userPrompt: `User request: "${query}"${
						maxPrice ? `\nBudget limit: ₹${maxPrice}` : ""
					}${genre ? `\nPreferred genre: ${genre}` : ""}\n\nCatalog:\n${JSON.stringify(
						catalogSummary
					)}`,
				});

				if (aiResult?.picks?.length) {
					const recommendations = aiResult.picks
						.map((pick) => {
							const book = bookById.get(String(pick.id));
							if (!book) return null;
							return {
								book,
								reason:
									typeof pick.reason === "string"
										? pick.reason
										: `Matches your "${query}" vibe.`,
							};
						})
						.filter(Boolean)
						.slice(0, 4);

					if (recommendations.length) {
						return res.status(200).json({
							message:
								aiResult.message ||
								`Here are my top picks for "${query}".`,
							mode: "ai",
							recommendations,
						});
					}
				}
			} catch (aiError) {
				console.error("AI recommend fallback:", aiError.message);
			}
		}

		const fallbackPicks = pool.slice(0, 4).map(({ book }) => {
			const genreLabel = book.genres?.join(", ") || "featured";
			const priceLabel = `₹${book.discountPrice}`;
			const reason = maxPrice
				? `${genreLabel} pick rated ${book.totalStars}★ and priced at ${priceLabel} within your ₹${maxPrice} budget.`
				: `${genreLabel} pick rated ${book.totalStars}★ (${priceLabel}) matching your request.`;
			return { book, reason };
		});

		const priceNote = maxPrice ? ` under ₹${maxPrice}` : "";
		return res.status(200).json({
			message: `Here are the best matching books${priceNote} from our catalog for "${query}".${
				hasAiKey()
					? ""
					: " (Add GEMINI_API_KEY in Bookery-server/.env for full AI explanations.)"
			}`,
			mode: "fallback",
			recommendations: fallbackPicks,
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not generate recommendations right now.",
		});
	}
};

const semanticSearchHandler = async (req, res) => {
	const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";
	const limit = Math.min(20, Math.max(1, parseInt(req.query?.limit, 10) || 12));

	if (!q) {
		return res.status(400).json({ message: "Query parameter 'q' is required." });
	}

	try {
		const maxPrice = extractPriceLimit(q);

		// Path 1: MongoDB Atlas Vector Search (when configured via ATLAS_VECTOR_INDEX + GEMINI_API_KEY)
		if (hasAiKey() && process.env.ATLAS_VECTOR_INDEX) {
			const queryVector = await embedText(q);
			if (queryVector) {
				try {
					const pipeline = [
						{
							$vectorSearch: {
								index: process.env.ATLAS_VECTOR_INDEX,
								path: "embedding",
								queryVector,
								numCandidates: Math.max(limit * 5, 50),
								limit,
							},
						},
						{ $project: { embedding: 0 } },
					];
					const products = await Product.aggregate(pipeline);
					if (products.length) {
						return res.status(200).json({ products, mode: "vector" });
					}
				} catch (vecErr) {
					console.error("Atlas vectorSearch fallback:", vecErr.message);
				}
			}
		}

		// Path 2: In-memory cosine similarity against stored embeddings (works on any MongoDB tier)
		const allBooks = await Product.find({}).select("+embedding").lean();
		const hasEmbeddings = allBooks.some((b) => Array.isArray(b.embedding) && b.embedding.length);
		if (hasAiKey() && hasEmbeddings) {
			const queryVector = await embedText(q);
			if (queryVector) {
				const scored = allBooks
					.map((book) => ({
						book: stripEmbedding(book),
						score: book.embedding?.length
							? cosineSimilarity(queryVector, book.embedding)
							: 0,
					}))
					.sort((a, b) => b.score - a.score)
					.slice(0, limit);
				return res.status(200).json({
					products: scored.map((item) => item.book),
					mode: "vector-local",
				});
			}
		}

		// Path 3: Smart lexical + genre + mood + price fallback
		const ranked = allBooks
			.map((book) => ({
				book: stripEmbedding(book),
				score: scoreBookByQuery(book, q, { maxPrice: maxPrice ?? undefined }),
			}))
			.filter((item) => item.score > 0.25)
			.sort((a, b) => b.score - a.score)
			.slice(0, limit);

		return res.status(200).json({
			products: ranked.map((item) => item.book),
			mode: "keyword",
		});
	} catch (error) {
		return res.status(500).json({
			message: "Search failed. Please try again later.",
		});
	}
};

const getProductInsightsHandler = async (req, res) => {
	const { productId } = req.params;
	if (!mongoose.Types.ObjectId.isValid(productId)) {
		return res.status(404).json({ message: "Product not found." });
	}

	try {
		const product = await Product.findById(productId);
		if (!product) {
			return res.status(404).json({ message: "Product not found." });
		}

		// Return cached insights immediately if present
		if (product.aiInsights?.summary && product.aiInsights?.generatedAt) {
			return res.status(200).json({
				insights: product.aiInsights,
				cached: true,
				mode: hasAiKey() ? "ai" : "cached",
			});
		}

		let insights = null;
		let mode = "fallback";

		if (hasAiKey()) {
			try {
				const aiData = await generateJson({
					systemPrompt:
						"You write crisp bookstore blurbs. Return JSON: {\"summary\": \"2 concise sentences summarizing the book vibe without spoilers\", \"bestFor\": [\"3 short reader personas\"], \"themes\": [\"3-4 short mood/theme tags\"]}.",
					userPrompt: `Title: ${product.title}\nAuthor: ${product.author}\nGenres: ${(
						product.genres || []
					).join(", ")}\nDescription: ${product.description}`,
					temperature: 0.3,
				});

				if (aiData?.summary) {
					insights = {
						summary: String(aiData.summary),
						bestFor: Array.isArray(aiData.bestFor)
							? aiData.bestFor.map(String).slice(0, 4)
							: [],
						themes: Array.isArray(aiData.themes)
							? aiData.themes.map(String).slice(0, 4)
							: [],
						generatedAt: new Date(),
					};
					mode = "ai";
				}
			} catch (aiError) {
				console.error("AI insights fallback:", aiError.message);
			}
		}

		if (!insights) {
			insights = buildLocalInsights(product);
		}

		// Only persist permanently when generated by AI so adding GEMINI_API_KEY later upgrades cached cards
		if (mode === "ai") {
			product.aiInsights = insights;
			await product.save();
		}

		return res.status(200).json({
			insights,
			cached: false,
			mode,
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not load book insights.",
		});
	}
};

const getPersonalizedPicksHandler = async (req, res) => {
	const limit = Math.min(8, Math.max(1, parseInt(req.query?.limit, 10) || 4));
	try {
		const user = await User.findById(req.userId).lean();
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		const interactedItems = [
			...(user.wishlist || []),
			...(user.cart || []),
			...(user.orders || []).flatMap((order) => order.items || []),
		];

		const excludedIds = new Set(interactedItems.map((item) => String(item._id || item.id)));
		const excludedNumericIds = new Set(
			interactedItems.map((item) => item.id).filter((id) => id !== undefined)
		);

		const allBooks = await Product.find({ inStock: true }).select("+embedding").lean();
		const candidates = allBooks.filter(
			(book) => !excludedIds.has(String(book._id)) && !excludedNumericIds.has(book.id)
		);

		const bookMap = new Map(allBooks.map((b) => [String(b._id), b]));
		const interactedVectors = interactedItems
			.map((item) => bookMap.get(String(item._id))?.embedding)
			.filter(Boolean);
		const profileVector = averageVectors(interactedVectors);

		const genreCounts = {};
		const authorCounts = {};
		for (const item of interactedItems) {
			for (const g of item.genres || []) {
				const key = g.toLowerCase();
				genreCounts[key] = (genreCounts[key] || 0) + 1;
			}
			if (item.author) {
				authorCounts[item.author] = (authorCounts[item.author] || 0) + 1;
			}
		}

		const topGenre = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

		const scored = (candidates.length ? candidates : allBooks).map((book) => {
			let score = 0;
			let reason = `Top-rated ${book.genres?.[0] || "book"} pick (${book.totalStars}★)`;

			if (profileVector && book.embedding?.length) {
				score = cosineSimilarity(profileVector, book.embedding) * 10;
				reason = "Matches the vibe of your saved and ordered books";
			} else {
				const genreScore = (book.genres || []).reduce(
					(acc, g) => acc + (genreCounts[g.toLowerCase()] || 0) * 3,
					0
				);
				const authorScore = (authorCounts[book.author] || 0) * 4;
				score = genreScore + authorScore + (book.totalStars || 0) * 0.6;

				if (authorScore > 0) {
					reason = `Because you like ${book.author}`;
				} else if (genreScore > 0) {
					reason = `Because you enjoy ${book.genres?.[0]}`;
				} else if (!interactedItems.length) {
					reason = `Popular ${book.genres?.[0] || "featured"} pick (${book.totalStars}★)`;
				}
			}

			return {
				book: stripEmbedding(book),
				score,
				reason,
			};
		});

		scored.sort((a, b) => b.score - a.score);
		const picks = scored.slice(0, limit).map(({ book, reason }) => ({ book, reason }));

		return res.status(200).json({
			picks,
			basedOn: interactedItems.length
				? topGenre
					? `your interest in ${topGenre}`
					: "your recent activity"
				: "top-rated books",
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not load personalized picks.",
		});
	}
};

module.exports = {
	recommendBooksHandler,
	semanticSearchHandler,
	getProductInsightsHandler,
	getPersonalizedPicksHandler,
};
