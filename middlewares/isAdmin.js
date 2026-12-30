const User = require("../models/user.model");

const isAdmin = async (req, res, next) => {
	try {
		const user = await User.findById(req.userId).select("role");
		if (!user || user.role !== "admin") {
			return res.status(403).json({
				message: "Forbidden. Admin access required.",
			});
		}
		return next();
	} catch (error) {
		return res.status(500).json({
			message: "Authorization check failed.",
		});
	}
};

module.exports = isAdmin;
