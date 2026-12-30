const jwt = require("jsonwebtoken");
const { getJwtSecret } = require("../config/env");

const verifyAuth = (req, res, next) => {
	const authHeader = req.headers.authorization;
	if (!authHeader || typeof authHeader !== "string") {
		return res.status(401).json({
			message: "Authorization error. Invalid token.",
		});
	}

	const token = authHeader.startsWith("Bearer ")
		? authHeader.slice(7).trim()
		: authHeader.trim();

	if (!token) {
		return res.status(401).json({
			message: "Authorization error. Invalid token.",
		});
	}

	try {
		const verifiedUser = jwt.verify(token, getJwtSecret());
		if (verifiedUser?.userId) {
			req.userId = verifiedUser.userId;
			req.userRole = verifiedUser.role || "user";
			return next();
		}
		return res.status(401).json({
			message: "Authorization error. Invalid token payload.",
		});
	} catch (error) {
		return res.status(401).json({
			message: "Authorization error. Invalid or expired token.",
		});
	}
};

module.exports = verifyAuth;
