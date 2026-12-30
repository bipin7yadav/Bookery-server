const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../models/user.model");
const { getJwtSecret } = require("../config/env");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const buildAuthResponse = (user, token) => ({
	token,
	_id: user._id,
	firstName: user.firstName,
	lastName: user.lastName,
	email: user.email,
	role: user.role || "user",
	cart: user.cart,
	orders: user.orders,
	address: user.address,
	wishlist: user.wishlist,
});

const extractPayload = (body) => (body && body.data ? body.data : body || {});

const signupHandler = async (req, res) => {
	const data = extractPayload(req.body);
	const firstName = typeof data.firstName === "string" ? data.firstName.trim() : "";
	const lastName = typeof data.lastName === "string" ? data.lastName.trim() : "";
	const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
	const password = typeof data.password === "string" ? data.password : "";

	if (!firstName || !lastName || !EMAIL_REGEX.test(email) || password.length < 6) {
		return res.status(400).json({
			message:
				"Please provide valid firstName, lastName, email, and a password of at least 6 characters.",
		});
	}

	let existingUser;
	try {
		existingUser = await User.findOne({ email });
	} catch (error) {
		return res
			.status(500)
			.json({ message: "Signup failed. Please try again later." });
	}

	if (existingUser) {
		return res.status(409).json({
			message: "User already exists with the same email address.",
		});
	}

	let hashedPassword;
	try {
		hashedPassword = await bcrypt.hash(password, 12);
	} catch (error) {
		return res
			.status(500)
			.json({ message: "Signup failed. Please try again later." });
	}

	const createdUser = new User({
		firstName,
		lastName,
		email,
		password: hashedPassword,
		role: "user",
		cart: [],
		orders: [],
		address: [],
		wishlist: [],
	});

	try {
		await createdUser.save();
	} catch (error) {
		if (error?.code === 11000) {
			return res.status(409).json({
				message: "User already exists with the same email address.",
			});
		}
		return res
			.status(500)
			.json({ message: "Signup failed. Please try again later." });
	}

	const token = jwt.sign(
		{
			userId: createdUser._id,
			email: createdUser.email,
			role: createdUser.role,
		},
		getJwtSecret(),
		{ expiresIn: "24h" }
	);

	return res.status(201).json({
		message: "Signup successful",
		user: buildAuthResponse(createdUser, token),
	});
};

const loginHandler = async (req, res) => {
	const data = extractPayload(req.body);
	const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
	const password = typeof data.password === "string" ? data.password : "";

	if (!email || !password) {
		return res.status(400).json({
			message: "Email and password are required.",
		});
	}

	let existingUser;
	try {
		existingUser = await User.findOne({ email });
	} catch (error) {
		return res
			.status(500)
			.json({ message: "Login failed. Please try again later." });
	}

	if (!existingUser) {
		return res.status(401).json({
			message: "Invalid credentials. Check your username and password.",
		});
	}

	let isValidPassword = false;
	try {
		isValidPassword = await bcrypt.compare(password, existingUser.password);
	} catch (error) {
		return res
			.status(500)
			.json({ message: "Login failed. Please try again later." });
	}

	if (!isValidPassword) {
		return res.status(401).json({
			message: "Invalid credentials. Check your username and password.",
		});
	}

	const token = jwt.sign(
		{
			userId: existingUser._id,
			email: existingUser.email,
			role: existingUser.role || "user",
		},
		getJwtSecret(),
		{ expiresIn: "24h" }
	);

	return res.status(200).json({
		message: "Login successful.",
		user: buildAuthResponse(existingUser, token),
	});
};

module.exports = { signupHandler, loginHandler };
