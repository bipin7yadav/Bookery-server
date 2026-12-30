const mongoose = require("mongoose");

const BookExplorerCacheSchema = new mongoose.Schema(
	{
		cacheKey: {
			type: String,
			required: true,
			unique: true,
			index: true,
		},
		title: String,
		author: String,
		spoilerLevel: {
			type: String,
			enum: ["none", "mild", "full"],
			default: "none",
		},
		dossier: {
			type: mongoose.Schema.Types.Mixed,
			required: true,
		},
		createdAt: {
			type: Date,
			default: Date.now,
			expires: 60 * 60 * 24 * 30, // 30-day TTL
		},
	},
	{ versionKey: false }
);

module.exports = mongoose.model("BookExplorerCache", BookExplorerCacheSchema);
