const mongoose = require("mongoose");
const { Product } = require("../models/product.model");
const { cosineSimilarity } = require("../services/ai.service");

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getAllProductsHandler = async (req, res) => {
	try {
		const { search, genre, minPrice, maxPrice, sort, inStock, page, limit } = req.query;
		const filter = {};

		if (search && String(search).trim()) {
			const regex = new RegExp(escapeRegex(String(search).trim()), "i");
			filter.$or = [
				{ title: regex },
				{ author: regex },
				{ description: regex },
				{ genres: regex },
				{ tags: regex },
			];
		}

		if (genre && String(genre).trim()) {
			const genreList = String(genre)
				.split(",")
				.map((g) => g.trim())
				.filter(Boolean);
			if (genreList.length) {
				filter.genres = {
					$in: genreList.map((g) => new RegExp(`^${escapeRegex(g)}$`, "i")),
				};
			}
		}

		if (minPrice !== undefined || maxPrice !== undefined) {
			filter.discountPrice = {};
			if (minPrice !== undefined && !Number.isNaN(Number(minPrice))) {
				filter.discountPrice.$gte = Number(minPrice);
			}
			if (maxPrice !== undefined && !Number.isNaN(Number(maxPrice))) {
				filter.discountPrice.$lte = Number(maxPrice);
			}
			if (!Object.keys(filter.discountPrice).length) {
				delete filter.discountPrice;
			}
		}

		if (inStock === "true") {
			filter.inStock = true;
		}

		let sortSpec = {};
		switch (sort) {
			case "price_asc":
				sortSpec = { discountPrice: 1 };
				break;
			case "price_desc":
				sortSpec = { discountPrice: -1 };
				break;
			case "rating_desc":
				sortSpec = { totalStars: -1, totalRatings: -1 };
				break;
			case "newest":
				sortSpec = { createdAt: -1 };
				break;
			default:
				sortSpec = { id: 1 };
		}

		if (page !== undefined || limit !== undefined) {
			const pageNum = Math.max(1, parseInt(page, 10) || 1);
			const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 12));
			const skip = (pageNum - 1) * limitNum;

			const [products, total] = await Promise.all([
				Product.find(filter).sort(sortSpec).skip(skip).limit(limitNum),
				Product.countDocuments(filter),
			]);

			return res.status(200).json({
				products,
				pagination: {
					total,
					page: pageNum,
					limit: limitNum,
					totalPages: Math.ceil(total / limitNum),
				},
			});
		}

		const products = await Product.find(filter).sort(sortSpec);
		return res.status(200).json({ products });
	} catch (error) {
		return res.status(500).json({
			message: "Could not retrieve products. Please try again later.",
		});
	}
};

const getProductHandler = async (req, res) => {
	const { productId } = req.params;
	if (!mongoose.Types.ObjectId.isValid(productId)) {
		return res.status(404).json({
			message: "Could not find product with the specified id",
		});
	}
	try {
		const product = await Product.findById(productId);
		if (!product) {
			return res.status(404).json({
				message: "Could not find product with the specified id",
			});
		}
		return res.status(200).json({ product });
	} catch (error) {
		return res
			.status(404)
			.json({ message: "Could not find product with the specified id" });
	}
};

const getSimilarProductsHandler = async (req, res) => {
	const { productId } = req.params;
	const limit = Math.min(8, Math.max(1, parseInt(req.query.limit, 10) || 4));

	if (!mongoose.Types.ObjectId.isValid(productId)) {
		return res.status(404).json({
			message: "Could not find product with the specified id",
		});
	}

	try {
		const target = await Product.findById(productId).select("+embedding").lean();
		if (!target) {
			return res.status(404).json({
				message: "Could not find product with the specified id",
			});
		}

		const candidates = await Product.find({ _id: { $ne: target._id } })
			.select("+embedding")
			.lean();

		const targetGenres = new Set((target.genres || []).map((g) => g.toLowerCase()));
		const targetTags = new Set((target.tags || []).map((t) => t.toLowerCase()));

		const scored = candidates.map((book) => {
			let score = 0;
			if (target.embedding?.length && book.embedding?.length) {
				score = cosineSimilarity(target.embedding, book.embedding) * 10;
			} else {
				const sharedGenres = (book.genres || []).filter((g) =>
					targetGenres.has(g.toLowerCase())
				).length;
				const sharedTags = (book.tags || []).filter((t) =>
					targetTags.has(t.toLowerCase())
				).length;
				score += sharedGenres * 4 + sharedTags * 3;
				if (book.author === target.author) score += 3;
				if (book.bookType === target.bookType) score += 0.5;
				score += (book.totalStars || 0) * 0.2;
			}
			const { embedding, ...cleanBook } = book;
			return { book: cleanBook, score };
		});

		scored.sort((a, b) => b.score - a.score);
		const products = scored.slice(0, limit).map((item) => item.book);

		return res.status(200).json({ products });
	} catch (error) {
		return res.status(500).json({
			message: "Could not find similar products. Please try again later.",
		});
	}
};

const postProductHandler = async (req, res) => {
	const { data } = req.body;
	if (!data || (Array.isArray(data) && !data.length)) {
		return res.status(400).json({
			message: "Product data is required.",
		});
	}
	try {
		await Product.insertMany(Array.isArray(data) ? data : [data]);
		const products = await Product.find({});
		return res.status(201).json({
			message: "Products added successfully.",
			products,
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not post data to products. Please try again later.",
		});
	}
};

module.exports = {
	getAllProductsHandler,
	getProductHandler,
	getSimilarProductsHandler,
	postProductHandler,
};
