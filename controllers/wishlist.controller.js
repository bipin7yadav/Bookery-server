const User = require("../models/user.model");
const { computeCartSummary, resolveCanonicalProduct } = require("./cart.controller");

const getAllWishlistItemsHandler = async (req, res) => {
	try {
		const user = await User.findById(req.userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}
		return res.status(200).json({ wishlist: user.wishlist || [] });
	} catch (error) {
		return res.status(500).json({
			message: "Could not retrieve wishlist items. Please try again later.",
		});
	}
};

const postItemToWishlistHandler = async (req, res) => {
	const userId = req.userId;
	const { product, productId } = req.body || {};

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

		const existing = user.wishlist.find(
			(item) => String(item._id) === String(canonicalProduct._id)
		);
		if (existing) {
			return res.status(200).json({
				wishlist: user.wishlist,
				message: "Item already in wishlist.",
			});
		}

		const wishlist = [canonicalProduct, ...user.wishlist];

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { wishlist } },
			{ new: true }
		);

		return res.status(201).json({ wishlist: updatedUser.wishlist });
	} catch (error) {
		return res.status(500).json({
			message: "Could not post item to wishlist. Please try again later.",
		});
	}
};

const deleteItemInWishlistHandler = async (req, res) => {
	const userId = req.userId;
	const { productId } = req.params;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		if (!user.wishlist.find((item) => String(item._id) === String(productId))) {
			return res.status(400).json({
				message: "Product ID not found. No such item exists in wishlist.",
			});
		}

		const wishlist = user.wishlist.filter(
			(item) => String(item._id) !== String(productId)
		);

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { wishlist } },
			{ new: true }
		);

		return res.status(200).json({ wishlist: updatedUser.wishlist });
	} catch (error) {
		return res.status(500).json({
			message: "Could not delete item from wishlist. Please try again later.",
		});
	}
};

const moveWishlistItemToCartHandler = async (req, res) => {
	const userId = req.userId;
	const { productId } = req.params;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		const wishlistItem = user.wishlist.find(
			(item) => String(item._id) === String(productId)
		);
		if (!wishlistItem) {
			return res.status(404).json({
				message: "Product not found in wishlist.",
			});
		}

		const plainItem = wishlistItem.toObject
			? wishlistItem.toObject()
			: { ...wishlistItem };

		if (plainItem.inStock === false) {
			return res.status(400).json({
				message: "This book is currently out of stock.",
			});
		}

		const updatedWishlist = user.wishlist.filter(
			(item) => String(item._id) !== String(productId)
		);

		const existingIndex = user.cart.findIndex(
			(item) => String(item._id) === String(productId)
		);
		let updatedCart;
		if (existingIndex >= 0) {
			updatedCart = user.cart.map((item, idx) => {
				const p = item.toObject ? item.toObject() : { ...item };
				return idx === existingIndex ? { ...p, qty: Math.min(99, (p.qty || 1) + 1) } : p;
			});
		} else {
			updatedCart = [
				{ ...plainItem, qty: 1 },
				...user.cart.map((item) => (item.toObject ? item.toObject() : item)),
			];
		}

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart: updatedCart, wishlist: updatedWishlist } },
			{ new: true }
		);

		return res.status(200).json({
			cart: updatedUser.cart,
			wishlist: updatedUser.wishlist,
			summary: computeCartSummary(updatedUser.cart),
			message: "Moved to cart.",
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not move item to cart. Please try again later.",
		});
	}
};

const moveAllWishlistToCartHandler = async (req, res) => {
	const userId = req.userId;

	try {
		const user = await User.findById(userId);
		if (!user) {
			return res.status(404).json({ message: "User not found." });
		}

		if (!user.wishlist.length) {
			return res.status(200).json({
				cart: user.cart,
				wishlist: [],
				summary: computeCartSummary(user.cart),
				movedCount: 0,
				message: "Wishlist is empty.",
			});
		}

		const updatedCart = user.cart.map((item) =>
			item.toObject ? item.toObject() : { ...item }
		);
		const remainingWishlist = [];
		let movedCount = 0;

		for (const wItem of user.wishlist) {
			const plain = wItem.toObject ? wItem.toObject() : { ...wItem };
			if (plain.inStock === false) {
				remainingWishlist.push(plain);
				continue;
			}
			const idx = updatedCart.findIndex(
				(cItem) => String(cItem._id) === String(plain._id)
			);
			if (idx >= 0) {
				updatedCart[idx] = {
					...updatedCart[idx],
					qty: Math.min(99, (updatedCart[idx].qty || 1) + 1),
				};
			} else {
				updatedCart.unshift({ ...plain, qty: 1 });
			}
			movedCount += 1;
		}

		const updatedUser = await User.findByIdAndUpdate(
			userId,
			{ $set: { cart: updatedCart, wishlist: remainingWishlist } },
			{ new: true }
		);

		return res.status(200).json({
			cart: updatedUser.cart,
			wishlist: updatedUser.wishlist,
			summary: computeCartSummary(updatedUser.cart),
			movedCount,
			message:
				remainingWishlist.length > 0
					? `Moved ${movedCount} in-stock item(s) to cart.`
					: `Moved ${movedCount} item(s) to cart.`,
		});
	} catch (error) {
		return res.status(500).json({
			message: "Could not move wishlist items to cart. Please try again later.",
		});
	}
};

module.exports = {
	getAllWishlistItemsHandler,
	postItemToWishlistHandler,
	deleteItemInWishlistHandler,
	moveWishlistItemToCartHandler,
	moveAllWishlistToCartHandler,
};
