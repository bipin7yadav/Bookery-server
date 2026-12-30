const fs = require("fs");
const path = require("path");

const CATALOG_PATH = path.join(__dirname, "../data/books-catalog.json");
const OUTPUT_PATH = path.join(__dirname, "../data/books.json");
const CONCURRENCY = 5;
const MIN_IMAGE_BYTES = 5000;
const REQUEST_TIMEOUT_MS = 10000;

const fetchWithTimeout = async (url, options = {}) => {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		return await fetch(url, {
			...options,
			signal: controller.signal,
			headers: {
				"User-Agent": "BookeryApp/1.0 (book cover fetcher)",
				...(options.headers || {}),
			},
		});
	} finally {
		clearTimeout(timer);
	}
};

const verifyImageUrl = async (url) => {
	if (!url || !url.startsWith("http")) return false;
	try {
		const res = await fetchWithTimeout(url, { method: "GET" });
		if (!res.ok) return false;
		const contentType = res.headers.get("content-type") || "";
		if (!contentType.startsWith("image/")) return false;
		const contentLengthHeader = res.headers.get("content-length");
		if (contentLengthHeader && Number(contentLengthHeader) < MIN_IMAGE_BYTES) {
			return false;
		}
		const buf = await res.arrayBuffer();
		return buf.byteLength >= MIN_IMAGE_BYTES;
	} catch {
		return false;
	}
};

const lookupOpenLibrary = async (title, author) => {
	const cleanAuthor = author.split("&")[0].trim();
	const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(
		title
	)}&author=${encodeURIComponent(cleanAuthor)}&limit=3&fields=isbn,cover_i,first_publish_year,number_of_pages_median`;
	const res = await fetchWithTimeout(url);
	if (!res.ok) return { candidates: [], meta: {} };
	const data = await res.json();
	const docs = data?.docs || [];
	const candidates = [];
	let meta = {};

	for (const doc of docs) {
		if (!meta.firstPublishYear && doc.first_publish_year) {
			meta.firstPublishYear = doc.first_publish_year;
		}
		if (!meta.pageCount && doc.number_of_pages_median) {
			meta.pageCount = doc.number_of_pages_median;
		}
		if (doc.cover_i) {
			candidates.push({
				url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg?default=false`,
				source: "openlibrary-id",
			});
		}
		const isbns = Array.isArray(doc.isbn) ? doc.isbn.slice(0, 3) : [];
		for (const isbn of isbns) {
			candidates.push({
				url: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`,
				source: "openlibrary-isbn",
			});
		}
	}

	return { candidates, meta };
};

const lookupGoogleBooks = async (title, author) => {
	const cleanAuthor = author.split("&")[0].trim();
	const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
		`intitle:${title} inauthor:${cleanAuthor}`
	)}&maxResults=3`;
	const res = await fetchWithTimeout(url);
	if (!res.ok) return [];
	const data = await res.json();
	const candidates = [];
	for (const item of data?.items || []) {
		const links = item?.volumeInfo?.imageLinks;
		if (!links) continue;
		const raw = links.thumbnail || links.smallThumbnail;
		if (raw) {
			const upgraded = raw
				.replace(/^http:\/\//i, "https://")
				.replace(/&edge=curl/i, "")
				.replace(/zoom=1/i, "zoom=2");
			candidates.push({ url: upgraded, source: "google-books" });
		}
	}
	return candidates;
};

const resolveBookCover = async (book) => {
	try {
		const { candidates: olCandidates } = await lookupOpenLibrary(book.title, book.author);
		for (const candidate of olCandidates.slice(0, 5)) {
			if (await verifyImageUrl(candidate.url)) {
				return candidate;
			}
		}
	} catch {
		// fall through to Google Books
	}

	try {
		const gbCandidates = await lookupGoogleBooks(book.title, book.author);
		for (const candidate of gbCandidates.slice(0, 3)) {
			if (await verifyImageUrl(candidate.url)) {
				return candidate;
			}
		}
	} catch {
		// fall through to fallback
	}

	return {
		url: `https://picsum.photos/seed/${encodeURIComponent(book.title)}/400/600`,
		source: "fallback",
	};
};

const runPool = async (items, worker, concurrency) => {
	const results = new Array(items.length);
	let index = 0;

	const next = async () => {
		while (index < items.length) {
			const current = index;
			index += 1;
			results[current] = await worker(items[current], current);
		}
	};

	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
	return results;
};

const main = async () => {
	const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
	const stats = { "openlibrary-id": 0, "openlibrary-isbn": 0, "google-books": 0, fallback: 0 };
	const missed = [];

	console.log(`Fetching real covers for ${catalog.books.length} books (concurrency=${CONCURRENCY})...`);

	const enrichedBooks = await runPool(
		catalog.books,
		async (book, idx) => {
			const { url, source } = await resolveBookCover(book);
			stats[source] = (stats[source] || 0) + 1;
			if (source === "fallback") missed.push(book.title);
			console.log(`[${idx + 1}/${catalog.books.length}] (${source}) ${book.title}`);
			return { ...book, coverImg: url, coverSource: source };
		},
		CONCURRENCY
	);

	console.log("Verifying category banner images...");
	const verifiedCategories = [];
	for (const cat of catalog.categories) {
		const ok = await verifyImageUrl(cat.categoryImage);
		console.log(`  [${ok ? "OK" : "FALLBACK"}] ${cat.categoryName}`);
		verifiedCategories.push({
			...cat,
			categoryImage: ok
				? cat.categoryImage
				: `https://picsum.photos/seed/bookery-${cat.categoryName.toLowerCase()}/600/450`,
		});
	}

	const output = {
		generatedAt: new Date().toISOString(),
		categories: verifiedCategories,
		books: enrichedBooks,
	};

	fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2));
	console.log("\n=== Cover Resolution Summary ===");
	console.log(stats);
	if (missed.length) {
		console.log("Books using fallback placeholder:", missed);
	}
	console.log(`Saved verified catalog to ${OUTPUT_PATH}`);
};

main().catch((err) => {
	console.error("Failed to fetch covers:", err);
	process.exit(1);
});
