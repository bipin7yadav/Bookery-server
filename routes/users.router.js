const express = require("express");
const router = express.Router();

const {
	getAllCartItemsHandler,
	postItemToCartHandler,
	updateItemInCartHandler,
	deleteItemInCartHandler,
	moveCartItemToWishlistHandler,
	clearCartItemsHandler,
} = require("../controllers/cart.controller");
const {
	getAllWishlistItemsHandler,
	postItemToWishlistHandler,
	deleteItemInWishlistHandler,
	moveWishlistItemToCartHandler,
	moveAllWishlistToCartHandler,
} = require("../controllers/wishlist.controller");

const {
	getAllAddressesHandler,
	postItemToAddressHandler,
	deleteItemInAddressHandler,
	updateItemInAddressHandler,
} = require("../controllers/addresses.controller");

const {
	getAllOrdersHandler,
	postItemToOrdersHandler,
} = require("../controllers/orders.controller");

router
	.route("/cart")
	.get(getAllCartItemsHandler)
	.post(postItemToCartHandler)
	.delete(clearCartItemsHandler);
router.route("/cart/clear").get(clearCartItemsHandler);
router.post("/cart/move-to-wishlist/:productId", moveCartItemToWishlistHandler);
router
	.route("/cart/:productId")
	.post(updateItemInCartHandler)
	.delete(deleteItemInCartHandler);

router
	.route("/wishlist")
	.get(getAllWishlistItemsHandler)
	.post(postItemToWishlistHandler);
router.post("/wishlist/move-all-to-cart", moveAllWishlistToCartHandler);
router.post("/wishlist/move-to-cart/:productId", moveWishlistItemToCartHandler);
router.delete("/wishlist/:productId", deleteItemInWishlistHandler);

router
	.route("/addresses")
	.get(getAllAddressesHandler)
	.post(postItemToAddressHandler);
router
	.route("/addresses/:addressId")
	.post(updateItemInAddressHandler)
	.delete(deleteItemInAddressHandler);

router.route("/orders").get(getAllOrdersHandler).post(postItemToOrdersHandler);

module.exports = router;
