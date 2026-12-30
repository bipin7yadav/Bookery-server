const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const getApiKey = () => (process.env.GEMINI_API_KEY || "").trim();
const getChatModel = () => (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
const getEmbeddingModel = () =>
	(process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001").trim();

const hasAiKey = () => Boolean(getApiKey());

const stripCodeFences = (text = "") =>
	text
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();

const generateJson = async ({ systemPrompt, userPrompt, temperature = 0.4 }) => {
	const apiKey = getApiKey();
	if (!apiKey) return null;

	const url = `${GEMINI_BASE_URL}/${getChatModel()}:generateContent?key=${encodeURIComponent(
		apiKey
	)}`;

	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			systemInstruction: {
				parts: [{ text: systemPrompt }],
			},
			contents: [
				{
					role: "user",
					parts: [{ text: userPrompt }],
				},
			],
			generationConfig: {
				temperature,
				responseMimeType: "application/json",
			},
		}),
	});

	if (!response.ok) {
		const errText = await response.text().catch(() => "");
		throw new Error(`Gemini API error ${response.status}: ${errText.slice(0, 200)}`);
	}

	const data = await response.json();
	const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
	if (!rawText) return null;

	return JSON.parse(stripCodeFences(rawText));
};

const embedText = async (text) => {
	const apiKey = getApiKey();
	if (!apiKey || !text?.trim()) return null;

	const url = `${GEMINI_BASE_URL}/${getEmbeddingModel()}:embedContent?key=${encodeURIComponent(
		apiKey
	)}`;

	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			model: `models/${getEmbeddingModel()}`,
			content: { parts: [{ text: text.slice(0, 4000) }] },
		}),
	});

	if (!response.ok) {
		return null;
	}

	const data = await response.json();
	const values = data?.embedding?.values;
	return Array.isArray(values) && values.length ? values : null;
};

const cosineSimilarity = (a, b) => {
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) {
		return 0;
	}
	let dot = 0;
	let normA = 0;
	let normB = 0;
	for (let i = 0; i < a.length; i += 1) {
		dot += a[i] * b[i];
		normA += a[i] * a[i];
		normB += b[i] * b[i];
	}
	if (!normA || !normB) return 0;
	return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

const averageVectors = (vectors) => {
	const valid = vectors.filter((v) => Array.isArray(v) && v.length > 0);
	if (!valid.length) return null;
	const dims = valid[0].length;
	const sameDim = valid.filter((v) => v.length === dims);
	const avg = new Array(dims).fill(0);
	for (const vec of sameDim) {
		for (let i = 0; i < dims; i += 1) {
			avg[i] += vec[i];
		}
	}
	return avg.map((x) => x / sameDim.length);
};

const STOP_WORDS = new Set([
	"a", "an", "the", "for", "and", "or", "with", "under", "below", "over", "about",
	"like", "read", "book", "books", "me", "i", "want", "looking", "something", "good",
	"great", "best", "to", "in", "of", "on", "is", "that", "this", "some", "my", "please",
	"recommend", "suggest", "show", "find",
]);

const tokenize = (text = "") =>
	String(text)
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ")
		.split(/\s+/)
		.filter((w) => w.length > 1 && !STOP_WORDS.has(w));

const extractPriceLimit = (query = "") => {
	const match = String(query).match(/(?:under|below|less than|<=?|max|budget)\s*[₹rs.\s]*(\d{2,5})/i);
	return match ? Number(match[1]) : null;
};

const scoreBookByQuery = (book, query = "", { maxPrice, genre } = {}) => {
	const effectivePrice =
		typeof book.discountPrice === "number" ? book.discountPrice : book.originalPrice;
	if (typeof maxPrice === "number" && effectivePrice > maxPrice) return -1;

	const genresLower = (book.genres || []).map((g) => g.toLowerCase());
	if (genre && !genresLower.includes(genre.toLowerCase())) return -1;

	const tokens = tokenize(query);
	if (!tokens.length) {
		return (book.totalStars || 0) * 1.5;
	}

	const haystackTitle = String(book.title || "").toLowerCase();
	const haystackAuthor = String(book.author || "").toLowerCase();
	const haystackDesc = String(book.description || "").toLowerCase();
	const haystackTags = (book.tags || []).join(" ").toLowerCase();
	const haystackGenres = genresLower.join(" ");

	let score = 0;
	for (const token of tokens) {
		if (haystackTitle.includes(token)) score += 5;
		if (haystackAuthor.includes(token)) score += 4;
		if (haystackGenres.includes(token)) score += 6;
		if (haystackTags.includes(token)) score += 5;
		if (haystackDesc.includes(token)) score += 2;
	}

	// Small boost for higher-rated books as tie-breaker
	score += Math.min(book.totalStars || 0, 5) * 0.25;
	return score;
};

const buildBookEmbeddingText = (book) =>
	[
		book.title,
		`by ${book.author}`,
		book.genres?.length ? `Genres: ${book.genres.join(", ")}` : "",
		book.tags?.length ? `Mood/Themes: ${book.tags.join(", ")}` : "",
		book.description,
	]
		.filter(Boolean)
		.join(". ");

const buildLocalInsights = (book) => {
	const firstSentence = String(book.description || "")
		.split(/(?<=[.!?])\s+/)
		.slice(0, 2)
		.join(" ")
		.trim();
	const genres = book.genres || [];
	const tags = book.tags || [];
	const ratingText =
		book.totalStars >= 4.4 ? "Highly rated page-turner" : "Reader-approved pick";

	return {
		summary:
			firstSentence ||
			`${book.title} by ${book.author} is a ${genres.join(" / ") || "compelling"} ${
				book.bookType || "book"
			}.`,
		bestFor: [
			...genres.map((g) => `Fans of ${g}`),
			ratingText,
			book.bookType ? `${book.bookType} collectors` : null,
		]
			.filter(Boolean)
			.slice(0, 4),
		themes: (tags.length ? tags : genres).slice(0, 4),
		generatedAt: new Date(),
	};
};

module.exports = {
	hasAiKey,
	generateJson,
	embedText,
	cosineSimilarity,
	averageVectors,
	tokenize,
	extractPriceLimit,
	scoreBookByQuery,
	buildBookEmbeddingText,
	buildLocalInsights,
};
