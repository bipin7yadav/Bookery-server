const mongoose = require("mongoose");

const BookRequestSchema = new mongoose.Schema(
	{
		normalizedKey: {
			type: String,
			required: true,
			unique: true,
			index: true,
		},
		title: {
			type: String,
			required: true,
			trim: true,
		},
		author: {
			type: String,
			default: "",
			trim: true,
		},
		requestCount: {
			type: Number,
			default: 1,
		},
		requestedBy: {
			type: [String],
			default: [],
		},
	},
	{ timestamps: true }
);

module.exports = mongoose.model("BookRequest", BookRequestSchema);
