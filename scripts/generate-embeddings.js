require("dotenv").config();
const mongoose = require("mongoose");
const { Product } = require("../models/product.model");
const {
	hasAiKey,
	embedText,
	buildBookEmbeddingText,
} = require("../services/ai.service");

const run = async () => {
	if (!hasAiKey()) {
		console.error("GEMINI_API_KEY is not set in .env. Add it and re-run this script.");
		process.exit(1);
	}

	await mongoose.connect(process.env.MONGO_URL, { dbName: "bookery-ecommerce-db" });
	console.log("Connected to MongoDB");

	const products = await Product.find({}).select("+embedding");
	let updated = 0;
	let skipped = 0;

	for (const product of products) {
		if (product.embedding?.length && !process.argv.includes("--force")) {
			skipped += 1;
			continue;
		}
		const text = buildBookEmbeddingText(product);
		const vector = await embedText(text);
		if (vector) {
			product.embedding = vector;
			await product.save();
			updated += 1;
			console.log(`Embedded [${updated}]: ${product.title} (${vector.length} dims)`);
		} else {
			console.warn(`Failed to embed: ${product.title}`);
		}
	}

	console.log(`Done. Updated: ${updated}, Skipped: ${skipped}`);
	await mongoose.disconnect();
};

run().catch((err) => {
	console.error("Embedding script failed:", err);
	process.exit(1);
});
