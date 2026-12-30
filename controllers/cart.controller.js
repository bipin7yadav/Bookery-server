const mongoose = require("mongoose");
const User = require("../models/user.model");
const { Product } = require("../models/product.model");

const FREE_DELIVERY_THRESHOLD = 500;
const DELIVERY_FEE = 49;

const stripItemFields = (doc) => {
	const raw = doc?.toObject ? doc.toObject() : { ...doc };
	delete raw.embedding;
	delete raw.aiInsights;
	delete raw.__v;
	return raw;
};

const computeCartSummary = (cart = []) => {
	let numItems = 0;
	let originalTotal = 0;
	let sellingTotal = 0;

	for (const item of cart) {
		const qty = Math.max(0, Number(item.qty) || 0);
		const orig = Number(item.originalPrice) || 0;
		const discountPct = Number(item.discountPercent) || 0;
		const selling = Math.floor(orig - orig * (discountPct / 100));
		numItems += qty;
		originalTotal += orig * qty;
		sellingTotal += selling * qty;
	}

	const discountTotal = Math.max(0, originalTotal - sellingTotal);
	const deliveryChargesApplicable = sellingTotal > 0 && sellingTotal < FREE_DELIVERY_THRESHOLD;
	const deliveryFee = deliveryChargesApplicable ? DELIVERY_FEE : 0;
	const amountForFreeDelivery =
		sellingTotal > 0 && sellingTotal < FREE_DELIVERY_THRESHOLD
			? Math.ceil(FREE_DELIVERY_THRESHOLD - sellingTotal)
			: 0;

	return {
		numItems,
		originalTotal,
		sellingTotal,
		discountTotal,
		deliveryChargesApplicable,
		deliveryFee,
		freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
		amountForFreeDelivery,
		subtotal: sellingTotal + deliveryFee,
	};
};

const resolveCanonicalProduct = async (productPayload) => {
	const candidateId = productPayload?._id || productPayload?.productId;
	if (candidateId && mongoose.Types.ObjectId.isValid(candidateId)) {
		const dbProduct = await Product.findById(candidateId).lean();
		if (dbProduct) return stripItemFields(dbProduct);
	}
	if (productPayload && typeof productPayload === "object" && productPayload.title) {
		return stripItemFields(productPayload);
	}
	return null;
};

const getAllCartItemsHandler = async (req, res) => {
	try {
		const user = await User.findById(req.userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}
		const cart = user.cart || [];
		return res.status(200).json({ cart, summary: computeCartSummary(cart) });
	} catch (error) {
		return res.status(500).json({
			message: "Could not retrieve cart items. Please try again later.",
		});
	}
};

const postItemToCartHandler = async (req, res) => {
	const { product, productId } = req.body || {};
	const userId = req.userId;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		const canonicalProduct = await resolveCanonicalProduct(
			product || (productId ? { _id: productId } : null)
		);
		if (!canonicalProduct) {
			return res.status(400).json({ message: "Valid product is required." });
		}

		if (canonicalProduct.inStock === false) {
			return res.status(400).json({ message: "This book is currently out of stock." });
		}

		const targetId = String(canonicalProduct._id);
		const existingIndex = user.cart.findIndex((item) => String(item._id) === targetId);

		let updatedUserCart;
		if (existingIndex >= 0) {
			updatedUserCart = user.cart.map((item, idx) => {
				const plain = item.toObject ? item.toObject() : { ...item };
				return idx === existingIndex ? { ...plain, qty: (plain.qty || 1) + 1 } : plain;
			});
		} else {
			updatedUserCart = [
				{
					...canonicalProduct,
					qty: 1,
				},
				...user.cart.map((item) => (item.toObject ? item.toObject() : item)),
			];
		}

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart: updatedUserCart } },
			{ new: true }
		);
		const cart = updatedUser.cart || [];
		return res.status(200).json({ cart, summary: computeCartSummary(cart) });
	} catch (error) {
		return res.status(500).json({
			message: "Could not post item to cart. Please try again later.",
		});
	}
};

const updateItemInCartHandler = async (req, res) => {
	const { action } = req.body || {};
	const { productId } = req.params;
	const userId = req.userId;

	if (!action || (action.type !== "increment" && action.type !== "decrement")) {
		return res.status(400).json({ message: "Invalid action type." });
	}

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		const target = user.cart.find((cartItem) => String(cartItem._id) === String(productId));
		if (!target) {
			return res.status(400).json({
				message: "Invalid product Id. No such product in cart.",
			});
		}

		let cart;
		if (action.type === "increment") {
			cart = user.cart.map((cartItem) => {
				const plain = cartItem.toObject ? cartItem.toObject() : { ...cartItem };
				return String(plain._id) === String(productId)
					? { ...plain, qty: Math.min(99, (plain.qty || 1) + 1) }
					: plain;
			});
		} else if ((target.qty || 1) <= 1) {
			// Remove automatically instead of allowing 0 or negative quantities
			cart = user.cart.filter((cartItem) => String(cartItem._id) !== String(productId));
		} else {
			cart = user.cart.map((cartItem) => {
				const plain = cartItem.toObject ? cartItem.toObject() : { ...cartItem };
				return String(plain._id) === String(productId)
					? { ...plain, qty: plain.qty - 1 }
					: plain;
			});
		}

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart } },
			{ new: true }
		);

		return res.status(200).json({
			cart: updatedUser.cart,
			summary: computeCartSummary(updatedUser.cart),
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not update item in cart. Please try again later.",
		});
	}
};

const deleteItemInCartHandler = async (req, res) => {
	const { productId } = req.params;
	const userId = req.userId;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		if (!user.cart.find((cartItem) => String(cartItem._id) === String(productId))) {
			return res.status(400).json({
				message: "Invalid product Id. No such product in cart.",
			});
		}

		const cart = user.cart.filter((cartItem) => String(cartItem._id) !== String(productId));
		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart } },
			{ new: true }
		);

		return res.status(200).json({
			cart: updatedUser.cart,
			summary: computeCartSummary(updatedUser.cart),
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not delete item in cart. Please try again later.",
		});
	}
};

const moveCartItemToWishlistHandler = async (req, res) => {
	const { productId } = req.params;
	const userId = req.userId;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		const cartItem = user.cart.find((item) => String(item._id) === String(productId));
		if (!cartItem) {
			return res.status(404).json({
				message: "Product not found in cart.",
			});
		}

		const plainItem = cartItem.toObject ? cartItem.toObject() : { ...cartItem };
		delete plainItem.qty;

		const updatedCart = user.cart.filter(
			(item) => String(item._id) !== String(productId)
		);
		const alreadyInWishlist = user.wishlist.some(
			(item) => String(item._id) === String(productId)
		);
		const updatedWishlist = alreadyInWishlist
			? user.wishlist
			: [plainItem, ...user.wishlist];

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart: updatedCart, wishlist: updatedWishlist } },
			{ new: true }
		);

		return res.status(200).json({
			cart: updatedUser.cart,
			wishlist: updatedUser.wishlist,
			summary: computeCartSummary(updatedUser.cart),
			message: alreadyInWishlist ? "Removed from cart (already in wishlist)." : "Moved to wishlist.",
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not move item to wishlist. Please try again later.",
		});
	}
};

const clearCartItemsHandler = async (req, res) => {
	const userId = req.userId;

	try {
		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart: [] } },
			{ new: true }
		);
		if (!updatedUser) {
			return res.status(404).json({ message: "User not found." });
		}

		return res.status(200).json({
			cart: updatedUser.cart,
			summary: computeCartSummary(updatedUser.cart),
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not clear items in cart. Please try again later.",
		});
	}
};

module.exports = {
	computeCartSummary,
	resolveCanonicalProduct,
	getAllCartItemsHandler,
	postItemToCartHandler,
	updateItemInCartHandler,
	deleteItemInCartHandler,
	moveCartItemToWishlistHandler,
	clearCartItemsHandler,
};
