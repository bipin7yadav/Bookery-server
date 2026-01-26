require('dotenv').config();
const mongoose = require('mongoose');
const { faker } = require('@faker-js/faker');
const bcrypt = require("bcryptjs");

const User = require("./models/user.model");

const Category = require("./models/category.model");

const productModule = require("./models/product.model");
const Product = productModule.Product || productModule;

// const seedDB = async () => {
//     try {
//         const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017/bookery';
//         await mongoose.connect(MONGO_URL, { dbName: "bookery-ecommerce-db" });
//         console.log('Connected to MongoDB');

//         // 1. Clean out existing data
//         await Category.deleteMany({});
//         await Product.deleteMany({});
//         await User.deleteMany({});
//         console.log("Old data cleared...");

//         // 2. Seed Categories
//         const categories = [];
//         for (let i = 1; i <= 5; i++) {
//             categories.push({
//                 categoryName: faker.commerce.department(),
//                 description: faker.lorem.sentence(),
//                 categoryImage: faker.image.urlLoremFlickr({ category: 'books' }),
//             });
//         }
//         await Category.insertMany(categories);
//         console.log("Categories seeded!");

//         // 3. Seed Products
//         const products = [];
//         for (let i = 1; i <= 20; i++) {
//             const originalPrice = parseInt(faker.commerce.price({ min: 200, max: 1000 }));
//             const discountPercent = faker.number.int({ min: 10, max: 50 });
//             const discountPrice = Math.floor(originalPrice - (originalPrice * (discountPercent / 100)));

//             products.push({
//                 id: i, // Required Number ID from your schema
//                 title: faker.commerce.productName(),
//                 author: faker.person.fullName(),
//                 description: faker.lorem.paragraph(),
//                 bookType: faker.helpers.arrayElement(["Hardcover", "Paperback"]),
//                 inStock: true,
//                 genres: [faker.commerce.productAdjective(), faker.commerce.productAdjective()],
//                 coverImg: `https://picsum.photos/seed/${i}/400/600`,
//                 offers: [{
//                     id: 100 + i,
//                     offer: "WELCOME20",
//                     offerText: "Special New User Discount",
//                     isOffer: true
//                 }],
//                 originalPrice,
//                 discountPercent,
//                 discountPrice,
//                 totalRatings: faker.number.int({ min: 10, max: 500 }),
//                 totalStars: faker.number.float({ min: 3, max: 5, fractionDigits: 1 })
//             });
//         }
//         const createdProducts = await Product.insertMany(products);
//         console.log("Products seeded!");

//         // 4. Seed Users
//         const users = [];
//         for (let i = 1; i <= 3; i++) {
//             users.push({
//                 firstName: faker.person.firstName(),
//                 lastName: faker.person.lastName(),
//                 email: faker.internet.email().toLowerCase(),
//                 password: "hashed_password_here",
//                 // Note: Using your original schema structure with embedded data
//                 cart: [{
//                     ...createdProducts[i].toObject(), // Copies the product data into cart
//                     qty: 1
//                 }],
//                 wishlist: [createdProducts[i + 5].toObject()],
//                 orders: [],
//                 address: [{
//                     name: faker.person.fullName(),
//                     addressLine: faker.location.streetAddress(),
//                     city: faker.location.city(),
//                     state: faker.location.state(),
//                     pincode: 400001,
//                     phoneNumber: 9876543210
//                 }]
//             });
//         }
//         await User.insertMany(users);
//         console.log("Users seeded!");

//         console.log("--- Seeding Completed Successfully 🌱 ---");
//         process.exit();
//     } catch (error) {
//         console.error("Error seeding database:", error);
//         process.exit(1);
//     }
// };

const seedDB = async () => {
	try {
		const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017/bookery';
		await mongoose.connect(MONGO_URL, { dbName: "bookery-ecommerce-db" });
		console.log('Connected to MongoDB');

		// 1. Clean out existing data
		await Category.deleteMany({});
		await Product.deleteMany({});
		await User.deleteMany({});

		// 2. Your Specific Genres/Categories
		const genresList = [
			"Fiction", "Non-Fiction", "Romance", 
			"Classics", "Fantasy", "Mystery", "Thriller"
		];

		const categoryDocs = genresList.map(name => ({
			categoryName: name,
			description: `Explore our collection of ${name} books.`,
			categoryImage: `https://picsum.photos/seed/${name}/400/400`,
		}));

		await Category.insertMany(categoryDocs);
		console.log("Categories (Genres) seeded!");

		// 3. Seed Products with your Genres
		const products = [];
		for (let i = 1; i <= 30; i++) {
			const originalPrice = faker.number.int({ min: 300, max: 1500 });
			const discountPercent = faker.helpers.arrayElement([10, 15, 20, 25]);
			const discountPrice = Math.floor(originalPrice - (originalPrice * (discountPercent / 100)));
			
			// Select a random genre from your list
			const selectedGenre = faker.helpers.arrayElement(genresList);

			products.push({
				id: i,
				title: faker.commerce.productName(),
				author: faker.person.fullName(),
				description: faker.lorem.paragraphs(2),
				bookType: faker.helpers.arrayElement(["Hardcover", "Paperback"]),
				inStock: true,
				genres: [selectedGenre], 
				coverImg: `https://picsum.photos/seed/book${i}/400/600`,
				offers: [{
					id: 200 + i,
					offer: "BOOKLOVER",
					offerText: "Flat 10% off",
					isOffer: true
				}],
				originalPrice,
				discountPercent,
				discountPrice,
				totalRatings: faker.number.int({ min: 5, max: 2000 }),
				totalStars: faker.number.float({ min: 3.5, max: 5, multipleOf: 0.1 })
			});
		}
		const createdProducts = await Product.insertMany(products);
		console.log("Products seeded with specific genres!");

		// 4. Seed 1 Sample User
		const hashedPassword = await bcrypt.hash("password123", 10);
		const user = new User({
			firstName: "John",
			lastName: "Doe",
			email: "test@example.com",
			password: hashedPassword,
			cart: [],
			wishlist: [],
			orders: [],
			address: [{
				name: "John Doe",
				addressLine: "123 Library Lane",
				city: "Mumbai",
				state: "Maharashtra",
				pincode: 400001,
				phoneNumber: 9876543210
			}]
		});
		await user.save();
		console.log("Sample User seeded!");

		console.log("--- Seeding Complete 🌱 ---");
		process.exit();
	} catch (error) {
		console.error("Error seeding database:", error);
		process.exit(1);
	}
};

seedDB();