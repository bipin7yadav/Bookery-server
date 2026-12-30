const express = require("express");
const router = express.Router();
const verifyAuth = require("../middlewares/verifyAuth");
const isAdmin = require("../middlewares/isAdmin");
const {
	getAllCategoriesHandler,
	getCategoryHandler,
	postCategoryHandler,
} = require("../controllers/categories.controller");

router
	.route("/")
	.get(getAllCategoriesHandler)
	.post(verifyAuth, isAdmin, postCategoryHandler);

router.get("/:categoryId", getCategoryHandler);

module.exports = router;
