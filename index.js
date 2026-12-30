const express = require("express");
require("dotenv").config();
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const routes = require("./routes");
const { validateEnv } = require("./config/env");

validateEnv();

const app = express();
const port = process.env.PORT || 5000;
const mongoURL = process.env.MONGO_URL;

const allowedOrigins = (process.env.CLIENT_URL || "")
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);

app.use(helmet());
app.use(
	cors({
		origin: allowedOrigins.length
			? (origin, callback) => {
					if (!origin || allowedOrigins.includes(origin)) {
						return callback(null, true);
					}
					return callback(new Error("Not allowed by CORS"));
			  }
			: true,
		credentials: true,
	})
);
app.use(express.json({ limit: "1mb" }));

const authLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 50,
	standardHeaders: true,
	legacyHeaders: false,
	message: { message: "Too many authentication attempts. Please try again later." },
});

const aiLimiter = rateLimit({
	windowMs: 60 * 1000,
	max: 30,
	standardHeaders: true,
	legacyHeaders: false,
	message: { message: "Too many AI requests. Please slow down and try again." },
});

app.use("/api/auth", authLimiter);
app.use("/api/ai", aiLimiter);
app.use("/api", routes);

app.get("/", (req, res) => {
	res.json({ status: "ok", service: "bookery-server" });
});

app.use((req, res) => {
	res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
	if (err?.type === "entity.parse.failed") {
		return res.status(400).json({ message: "Invalid JSON payload." });
	}
	console.error("Unhandled server error:", err.message);
	return res.status(err.status || 500).json({
		message: err.message || "Internal server error.",
	});
});

mongoose
	.connect(mongoURL, { dbName: "bookery-ecommerce-db" })
	.then(() => {
		app.listen(port, () => {
			console.log(`Listening on port ${port}...`);
			console.log("Connected to database successfully!");
		});
	})
	.catch((error) => {
		console.log("Connection Failed!", error);
		process.exit(1);
	});
