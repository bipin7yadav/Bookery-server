const express = require("express");
const router = express.Router();
const verifyAuth = require("../middlewares/verifyAuth");
const {
	recommendBooksHandler,
	semanticSearchHandler,
	getProductInsightsHandler,
	getPersonalizedPicksHandler,
} = require("../controllers/ai.controller");

router.post("/recommend", recommendBooksHandler);
router.get("/search", semanticSearchHandler);
router.get("/insights/:productId", getProductInsightsHandler);
router.get("/for-you", verifyAuth, getPersonalizedPicksHandler);

module.exports = router;
