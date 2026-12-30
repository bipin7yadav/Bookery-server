const express = require("express");
const router = express.Router();
const verifyAuth = require("../middlewares/verifyAuth");
const isAdmin = require("../middlewares/isAdmin");
const {
	getAllProductsHandler,
	postProductHandler,
	getProductHandler,
	getSimilarProductsHandler,
} = require("../controllers/products.controller");

router
	.route("/")
	.get(getAllProductsHandler)
	.post(verifyAuth, isAdmin, postProductHandler);

router.get("/:productId/similar", getSimilarProductsHandler);
router.get("/:productId", getProductHandler);

module.exports = router;
