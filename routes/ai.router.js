const express = require("express");
const router = express.Router();
const verifyAuth = require("../middlewares/verifyAuth");
const {
	recommendBooksHandler,
	semanticSearchHandler,
	getProductInsightsHandler,
	getPersonalizedPicksHandler,
} = require("../controllers/ai.controller");
const {
	bookExplorerHandler,
	requestBookHandler,
	compareBooksHandler,
	readingRoadmapHandler,
	cartCompanionHandler,
} = require("../controllers/aiExplorer.controller");

router.post("/recommend", recommendBooksHandler);
router.get("/search", semanticSearchHandler);
router.get("/insights/:productId", getProductInsightsHandler);
router.get("/for-you", verifyAuth, getPersonalizedPicksHandler);

// Universal Book Explorer & next-wave AI endpoints
router.post("/book-explorer", bookExplorerHandler);
router.post("/book-requests", requestBookHandler);
router.post("/compare", compareBooksHandler);
router.post("/roadmap", readingRoadmapHandler);
router.post("/cart-companion", cartCompanionHandler);

module.exports = router;
