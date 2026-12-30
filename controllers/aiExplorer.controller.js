const { Product } = require("../models/product.model");
const BookExplorerCache = require("../models/bookExplorerCache.model");
const BookRequest = require("../models/bookRequest.model");
const {
	hasAiKey,
	generateJson,
	embedText,
	cosineSimilarity,
	averageVectors,
	scoreBookByQuery,
} = require("../services/ai.service");

const FREE_DELIVERY_THRESHOLD = 500;

const normalizeKey = (...parts) =>
	parts
		.map((p) => String(p || "").toLowerCase().trim().replace(/\s+/g, " "))
		.filter(Boolean)
		.join("|");

const stripEmbedding = (book) => {
	if (!book) return null;
	const { embedding, ...rest } = book;
	return rest;
};

const findStoreMatch = async (bookTitle, author = "") => {
	const cleanTitle = String(bookTitle || "").trim();
	if (!cleanTitle) return null;
	const escaped = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const exact = await Product.findOne({
		title: { $regex: `^${escaped}$`, $options: "i" },
	})
		.select("+embedding")
		.lean();
	if (exact) return exact;

	const partial = await Product.find({
		title: { $regex: escaped, $options: "i" },
	})
		.select("+embedding")
		.limit(5)
		.lean();

	if (!partial.length) return null;
	if (author?.trim()) {
		const authorLower = author.trim().toLowerCase();
		const byAuthor = partial.find((p) =>
			String(p.author || "").toLowerCase().includes(authorLower)
		);
		if (byAuthor) return byAuthor;
	}
	return partial[0];
};

const findSimilarInStore = async ({ queryText, sourceVector = null, excludeId = null, limit = 4 }) => {
	const allBooks = await Product.find({ inStock: true }).select("+embedding").lean();
	const candidates = excludeId
		? allBooks.filter((b) => String(b._id) !== String(excludeId))
		: allBooks;

	let vector = sourceVector;
	if (!vector && hasAiKey() && queryText?.trim()) {
		vector = await embedText(queryText);
	}

	const hasStoredEmbeddings = candidates.some(
		(b) => Array.isArray(b.embedding) && b.embedding.length
	);

	if (vector && hasStoredEmbeddings) {
		return candidates
			.map((b) => ({
				book: stripEmbedding(b),
				score: b.embedding?.length ? cosineSimilarity(vector, b.embedding) : 0,
			}))
			.sort((a, b) => b.score - a.score)
			.slice(0, limit)
			.map((item) => item.book);
	}

	return candidates
		.map((b) => ({
			book: stripEmbedding(b),
			score: scoreBookByQuery(b, queryText || ""),
		}))
		.sort((a, b) => b.score - a.score)
		.slice(0, limit)
		.map((item) => item.book);
};

const spoilerRules = {
	none: "STRICTLY NO SPOILERS: Do not reveal plot twists, deaths, secret identities, or endings.",
	mild: "MILD SPOILERS ALLOWED: You may describe the premise and early/mid-book turns, but do not reveal the ending or final twist.",
	full: "FULL DISCUSSION ALLOWED: You may freely discuss endings, twists, and deeper plot analysis.",
};

// POST /api/ai/book-explorer
const bookExplorerHandler = async (req, res) => {
	const bookTitle = typeof req.body?.bookTitle === "string" ? req.body.bookTitle.trim() : "";
	const author = typeof req.body?.author === "string" ? req.body.author.trim() : "";
	const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
	const spoilerLevel = ["none", "mild", "full"].includes(req.body?.spoilerLevel)
		? req.body.spoilerLevel
		: "none";
	const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

	if (!bookTitle || bookTitle.length > 200) {
		return res.status(400).json({ message: "Please enter a book title (1–200 characters)." });
	}
	if (question.length > 500) {
		return res.status(400).json({ message: "Question must be 500 characters or fewer." });
	}

	try {
		const matchedBook = await findStoreMatch(bookTitle, author);
		const inStore = Boolean(matchedBook);
		const storeBook = matchedBook ? stripEmbedding(matchedBook) : null;

		const isGeneralDossier = !question && history.length === 0;
		const cacheKey = normalizeKey(bookTitle, author, spoilerLevel);

		// Return cached dossier if available for general lookup
		if (isGeneralDossier) {
			const cached = await BookExplorerCache.findOne({ cacheKey }).lean();
			if (cached?.dossier) {
				const similarInStore = await findSimilarInStore({
					queryText: `${cached.dossier.title} ${cached.dossier.genreTags?.join(" ") || ""} ${
						cached.dossier.overview || ""
					}`,
					sourceVector: matchedBook?.embedding || null,
					excludeId: matchedBook?._id || null,
					limit: 4,
				});
				return res.status(200).json({
					dossier: cached.dossier,
					inStore,
					storeBook,
					similarInStore,
					spoilerLevel,
					cached: true,
					mode: "ai",
				});
			}
		}

		let dossier = null;
		let mode = "fallback";

		if (hasAiKey()) {
			try {
				const historyText = history
					.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${String(m.content || "").slice(0, 300)}`)
					.join("\n");

				const aiData = await generateJson({
					systemPrompt: `You are Booknook's expert literary guide. You can discuss ANY published book in the world, whether or not the store carries it. ${spoilerRules[spoilerLevel]}
Return valid JSON with this exact shape:
{
  "title": "canonical book title",
  "author": "author name",
  "publishedYear": "year or null",
  "genreTags": ["2-4 short tags"],
  "overview": "concise 2-3 sentence summary of what the book is about",
  "keyThemes": ["3-5 core themes"],
  "whoShouldRead": ["3 short reader personas"],
  "pacing": "Fast / Steady / Slow-burn",
  "difficulty": "Light / Moderate / Dense",
  "strengths": ["2-3 concise strengths"],
  "watchOuts": ["1-2 balanced caveats"],
  "answer": "direct, helpful answer to the user's question (or null if no specific question was asked)",
  "suggestedQuestions": ["3 short engaging follow-up questions about this book"]
}
If you are genuinely unsure about an obscure or non-existent title, be honest in overview and avoid inventing plot details.`,
					userPrompt: `Book: "${bookTitle}"${author ? ` by ${author}` : ""}${
						storeBook ? `\nStore description reference: ${storeBook.description}` : ""
					}${historyText ? `\nRecent conversation:\n${historyText}` : ""}${
						question
							? `\nUser's specific question: "${question}"`
							: "\nProvide a complete book dossier."
					}`,
					temperature: 0.35,
				});

				if (aiData?.overview) {
					dossier = {
						title: String(aiData.title || bookTitle),
						author: String(aiData.author || author || storeBook?.author || "Unknown Author"),
						publishedYear: aiData.publishedYear || storeBook?.publishedYear || null,
						genreTags: Array.isArray(aiData.genreTags) ? aiData.genreTags.map(String).slice(0, 5) : [],
						overview: String(aiData.overview),
						keyThemes: Array.isArray(aiData.keyThemes) ? aiData.keyThemes.map(String).slice(0, 5) : [],
						whoShouldRead: Array.isArray(aiData.whoShouldRead) ? aiData.whoShouldRead.map(String).slice(0, 4) : [],
						pacing: String(aiData.pacing || "Steady"),
						difficulty: String(aiData.difficulty || "Moderate"),
						strengths: Array.isArray(aiData.strengths) ? aiData.strengths.map(String).slice(0, 3) : [],
						watchOuts: Array.isArray(aiData.watchOuts) ? aiData.watchOuts.map(String).slice(0, 2) : [],
						answer: aiData.answer ? String(aiData.answer) : null,
						suggestedQuestions: Array.isArray(aiData.suggestedQuestions)
							? aiData.suggestedQuestions.map(String).slice(0, 3)
							: [],
					};
					mode = "ai";
				}
			} catch (err) {
				console.error("Book explorer AI fallback:", err.message);
			}
		}

		if (!dossier) {
			dossier = {
				title: storeBook?.title || bookTitle,
				author: storeBook?.author || author || "Unknown Author",
				publishedYear: storeBook?.publishedYear || null,
				genreTags: storeBook?.genres || [],
				overview: storeBook
					? storeBook.description
					: `We couldn't connect to Gemini right now to generate a full dossier for "${bookTitle}". Below are the closest similar books currently in our store.`,
				keyThemes: storeBook?.tags || storeBook?.genres || [],
				whoShouldRead: storeBook?.genres?.map((g) => `Readers who enjoy ${g}`) || [],
				pacing: "Steady",
				difficulty: "Moderate",
				strengths: storeBook ? [`Rated ${storeBook.totalStars}★ by readers`, `${storeBook.bookType} edition`] : [],
				watchOuts: ["Add or verify GEMINI_API_KEY in Bookery-server/.env for full AI analysis of any external book."],
				answer: question
					? "Live AI answers require an active GEMINI_API_KEY on the server."
					: null,
				suggestedQuestions: [
					`Is "${bookTitle}" beginner-friendly?`,
					`What books feel similar to "${bookTitle}"?`,
					`What are the main themes in "${bookTitle}"?`,
				],
			};
		}

		if (isGeneralDossier && mode === "ai") {
			await BookExplorerCache.findOneAndUpdate(
				{ cacheKey },
				{ cacheKey, title: dossier.title, author: dossier.author, spoilerLevel, dossier, createdAt: new Date() },
				{ upsert: true }
			).catch(() => {});
		}

		const similarInStore = await findSimilarInStore({
			queryText: `${dossier.title} ${dossier.author} ${dossier.genreTags.join(" ")} ${dossier.keyThemes.join(" ")} ${dossier.overview}`,
			sourceVector: matchedBook?.embedding || null,
			excludeId: matchedBook?._id || null,
			limit: 4,
		});

		return res.status(200).json({
			dossier,
			inStore,
			storeBook,
			similarInStore,
			spoilerLevel,
			cached: false,
			mode,
		});
	} catch (error) {
		return res.status(500).json({ message: "Could not explore this book right now." });
	}
};

// POST /api/ai/book-requests
const requestBookHandler = async (req, res) => {
	const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
	const author = typeof req.body?.author === "string" ? req.body.author.trim() : "";
	const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";

	if (!title || title.length > 200) {
		return res.status(400).json({ message: "Valid book title is required." });
	}

	try {
		const normalizedKey = normalizeKey(title, author);
		const update = {
			$inc: { requestCount: 1 },
			$setOnInsert: { normalizedKey, title, author },
		};
		if (email) {
			update.$addToSet = { requestedBy: email };
		}
		const saved = await BookRequest.findOneAndUpdate({ normalizedKey }, update, {
			upsert: true,
			new: true,
		});
		return res.status(201).json({
			message: `Thanks! We logged your request for "${saved.title}".`,
			request: {
				title: saved.title,
				author: saved.author,
				requestCount: saved.requestCount,
			},
		});
	} catch (error) {
		return res.status(500).json({ message: "Could not save book request." });
	}
};

// POST /api/ai/compare
const compareBooksHandler = async (req, res) => {
	const bookA = typeof req.body?.bookA === "string" ? req.body.bookA.trim() : "";
	const bookB = typeof req.body?.bookB === "string" ? req.body.bookB.trim() : "";

	if (!bookA || !bookB) {
		return res.status(400).json({ message: "Please provide both book titles to compare." });
	}

	try {
		const [matchA, matchB] = await Promise.all([findStoreMatch(bookA), findStoreMatch(bookB)]);

		let comparison = null;
		let mode = "fallback";

		if (hasAiKey()) {
			try {
				const aiData = await generateJson({
					systemPrompt:
						'You are a knowledgeable bookseller. Compare ANY two books clearly and fairly without major spoilers. Return JSON: {"summary": "2-sentence overview", "bookA": {"title": "", "author": "", "tone": "", "pacing": "", "depth": "", "bestFor": "", "keyTakeaway": ""}, "bookB": {"title": "", "author": "", "tone": "", "pacing": "", "depth": "", "bestFor": "", "keyTakeaway": ""}, "pickAIf": "1 concise sentence", "pickBIf": "1 concise sentence", "verdict": "1-2 sentence recommendation"}',
					userPrompt: `Compare "${bookA}" vs "${bookB}".`,
					temperature: 0.35,
				});
				if (aiData?.bookA && aiData?.bookB) {
					comparison = aiData;
					mode = "ai";
				}
			} catch (err) {
				console.error("Compare AI fallback:", err.message);
			}
		}

		if (!comparison) {
			comparison = {
				summary: `Side-by-side snapshot of ${bookA} and ${bookB}. Add GEMINI_API_KEY for a full literary comparison.`,
				bookA: {
					title: matchA?.title || bookA,
					author: matchA?.author || "—",
					tone: matchA?.tags?.[0] || "—",
					pacing: "—",
					depth: "—",
					bestFor: matchA?.genres?.join(", ") || "—",
					keyTakeaway: matchA?.description?.slice(0, 120) || "—",
				},
				bookB: {
					title: matchB?.title || bookB,
					author: matchB?.author || "—",
					tone: matchB?.tags?.[0] || "—",
					pacing: "—",
					depth: "—",
					bestFor: matchB?.genres?.join(", ") || "—",
					keyTakeaway: matchB?.description?.slice(0, 120) || "—",
				},
				pickAIf: `You're interested in ${matchA?.genres?.[0] || bookA}.`,
				pickBIf: `You're interested in ${matchB?.genres?.[0] || bookB}.`,
				verdict: "Both are worth exploring depending on your current reading mood.",
			};
		}

		return res.status(200).json({
			comparison,
			storeMatches: {
				bookA: stripEmbedding(matchA),
				bookB: stripEmbedding(matchB),
			},
			mode,
		});
	} catch (error) {
		return res.status(500).json({ message: "Could not compare these books right now." });
	}
};

// POST /api/ai/roadmap
const readingRoadmapHandler = async (req, res) => {
	const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
	if (!goal || goal.length > 300) {
		return res.status(400).json({ message: "Please describe your reading goal (1–300 characters)." });
	}

	try {
		const allBooks = await Product.find({ inStock: true }).lean();
		const catalogCompact = allBooks.slice(0, 60).map((b) => ({
			id: String(b._id),
			title: b.title,
			author: b.author,
			genres: b.genres,
		}));

		let roadmap = null;
		let mode = "fallback";

		if (hasAiKey()) {
			try {
				const aiData = await generateJson({
					systemPrompt:
						'Create a concise, practical 3-to-5 step reading roadmap for a user goal. Prefer books from the provided store catalog when relevant (using their exact id), and you may include famous external books (with id: null) when helpful. Return JSON: {"title": "roadmap headline", "intro": "1-2 sentence motivation", "steps": [{"step": 1, "title": "exact book title", "author": "author", "catalogId": "exact id or null", "why": "1 concise sentence why this comes at this stage"}]}',
					userPrompt: `Goal: "${goal}"\n\nStore catalog:\n${JSON.stringify(catalogCompact)}`,
					temperature: 0.4,
				});
				if (Array.isArray(aiData?.steps) && aiData.steps.length) {
					const byId = new Map(allBooks.map((b) => [String(b._id), b]));
					const steps = await Promise.all(
						aiData.steps.slice(0, 5).map(async (step, idx) => {
							const matched =
								(step.catalogId && byId.get(String(step.catalogId))) ||
								(await findStoreMatch(step.title, step.author));
							return {
								step: idx + 1,
								title: String(step.title),
								author: String(step.author || matched?.author || ""),
								why: String(step.why || ""),
								inStore: Boolean(matched),
								storeBook: matched ? stripEmbedding(matched) : null,
							};
						})
					);
					roadmap = {
						title: String(aiData.title || `Reading Roadmap: ${goal}`),
						intro: String(aiData.intro || ""),
						steps,
					};
					mode = "ai";
				}
			} catch (err) {
				console.error("Roadmap AI fallback:", err.message);
			}
		}

		if (!roadmap) {
			const topMatches = allBooks
				.map((b) => ({ book: b, score: scoreBookByQuery(b, goal) }))
				.sort((a, b) => b.score - a.score)
				.slice(0, 4);
			roadmap = {
				title: `Reading Plan for "${goal}"`,
				intro: "Start with the first pick and work through these in order.",
				steps: topMatches.map(({ book }, idx) => ({
					step: idx + 1,
					title: book.title,
					author: book.author,
					why: `${book.genres?.join(", ") || "Featured"} pick rated ${book.totalStars}★.`,
					inStore: true,
					storeBook: book,
				})),
			};
		}

		return res.status(200).json({ roadmap, mode });
	} catch (error) {
		return res.status(500).json({ message: "Could not build reading roadmap right now." });
	}
};

// POST /api/ai/cart-companion
const cartCompanionHandler = async (req, res) => {
	const items = Array.isArray(req.body?.items) ? req.body.items : [];
	if (!items.length) {
		return res.status(200).json({ suggestions: [], amountForFreeDelivery: 0 });
	}

	try {
		const cartIds = new Set(items.map((i) => String(i._id || "")));
		let sellingTotal = 0;
		for (const item of items) {
			const qty = Math.max(1, Number(item.qty) || 1);
			const orig = Number(item.originalPrice) || 0;
			const disc = Number(item.discountPercent) || 0;
			sellingTotal += Math.floor(orig - orig * (disc / 100)) * qty;
		}
		const amountForFreeDelivery = Math.max(0, Math.ceil(FREE_DELIVERY_THRESHOLD - sellingTotal));

		const allBooks = await Product.find({ inStock: true }).select("+embedding").lean();
		const cartBooks = allBooks.filter((b) => cartIds.has(String(b._id)));
		const candidates = allBooks.filter((b) => !cartIds.has(String(b._id)));

		const profileVector = averageVectors(cartBooks.map((b) => b.embedding).filter(Boolean));
		const cartGenres = new Set(
			items.flatMap((i) => (i.genres || []).map((g) => g.toLowerCase()))
		);

		const scored = candidates.map((book) => {
			let score = 0;
			if (profileVector && book.embedding?.length) {
				score = cosineSimilarity(profileVector, book.embedding) * 10;
			} else {
				const shared = (book.genres || []).filter((g) =>
					cartGenres.has(g.toLowerCase())
				).length;
				score = shared * 3 + (book.totalStars || 0) * 0.6;
			}
			// Boost books that help reach free delivery when user is below ₹500
			if (amountForFreeDelivery > 0 && book.discountPrice >= amountForFreeDelivery && book.discountPrice <= amountForFreeDelivery + 350) {
				score += 2.5;
			}
			const reason =
				amountForFreeDelivery > 0 && book.discountPrice >= amountForFreeDelivery
					? `Unlocks FREE delivery & pairs well with your cart`
					: `Pairs well with ${items[0]?.title || "your cart"}`;

			return { book: stripEmbedding(book), score, reason };
		});

		scored.sort((a, b) => b.score - a.score);
		return res.status(200).json({
			suggestions: scored.slice(0, 2).map(({ book, reason }) => ({ book, reason })),
			amountForFreeDelivery,
		});
	} catch (error) {
		return res.status(500).json({ message: "Could not load cart suggestions." });
	}
};

module.exports = {
	bookExplorerHandler,
	requestBookHandler,
	compareBooksHandler,
	readingRoadmapHandler,
	cartCompanionHandler,
};
