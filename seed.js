require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("./models/user.model");
const Category = require("./models/category.model");
const { Product } = require("./models/product.model");

const VERIFIED_PATH = path.join(__dirname, "data/books.json");
const FALLBACK_PATH = path.join(__dirname, "data/books-catalog.json");

const seedDB = async () => {
	try {
		const dataPath = fs.existsSync(VERIFIED_PATH) ? VERIFIED_PATH : FALLBACK_PATH;
		const catalog = JSON.parse(fs.readFileSync(dataPath, "utf8"));
		console.log(`Loaded ${catalog.books.length} books from ${path.basename(dataPath)}`);

		const MONGO_URL = process.env.MONGO_URL || "mongodb://localhost:27017/bookery";
		await mongoose.connect(MONGO_URL, { dbName: "bookery-ecommerce-db" });
		console.log("Connected to MongoDB");

		const resetUsers = process.argv.includes("--reset-users");
		const clearCartWishlist = process.argv.includes("--clear-carts");

		await Category.deleteMany({});
		await Product.deleteMany({});

		if (resetUsers) {
			await User.deleteMany({});
		} else if (clearCartWishlist) {
			await User.updateMany({}, { $set: { cart: [], wishlist: [] } });
		}

		await Category.insertMany(catalog.categories);
		console.log(`Seeded ${catalog.categories.length} categories.`);

		const products = catalog.books.map((book, idx) => {
			const { coverSource, ...rest } = book;
			return {
				id: idx + 1,
				...rest,
				inStock: typeof book.inStock === "boolean" ? book.inStock : true,
				coverImg:
					book.coverImg ||
					`https://picsum.photos/seed/bookery-cover-${idx + 1}/400/600`,
				offers: [
					{
						id: 200 + idx + 1,
						offer: "BOOKLOVER",
						offerText: "Flat 10% off",
						isOffer: true,
					},
				],
				discountPrice: Math.floor(
					book.originalPrice - book.originalPrice * (book.discountPercent / 100)
				),
			};
		});

		await Product.insertMany(products);
		console.log(`Seeded ${products.length} real books.`);

		if (resetUsers) {
			const hashedPassword = await bcrypt.hash("password123", 12);
			await User.create({
				firstName: "John",
				lastName: "Doe",
				email: "test@example.com",
				password: hashedPassword,
				role: "user",
				cart: [],
				wishlist: [],
				orders: [],
				address: [
					{
						name: "John Doe",
						addressLine: "123 Library Lane",
						city: "Mumbai",
						state: "Maharashtra",
						pincode: 400001,
						phoneNumber: 9876543210,
					},
				],
			});
			console.log("Seeded sample user (test@example.com / password123).");
		} else {
			console.log("Preserved existing users and orders.");
		}

		console.log("--- Seeding Complete ---");
		process.exit(0);
	} catch (error) {
		console.error("Error seeding database:", error);
		process.exit(1);
	}
};

seedDB();
