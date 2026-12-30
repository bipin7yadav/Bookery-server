require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("./models/user.model");
const Category = require("./models/category.model");
const { Product } = require("./models/product.model");

const CATEGORIES = [
	{
		categoryName: "Fiction",
		description: "Contemporary stories, literary gems, and unforgettable characters.",
		categoryImage: "https://picsum.photos/seed/bookery-fiction/600/450",
	},
	{
		categoryName: "Non-Fiction",
		description: "Real-world insights on habits, history, science, and personal growth.",
		categoryImage: "https://picsum.photos/seed/bookery-nonfiction/600/450",
	},
	{
		categoryName: "Romance",
		description: "Heartwarming love stories, witty banter, and second-chance escapes.",
		categoryImage: "https://picsum.photos/seed/bookery-romance/600/450",
	},
	{
		categoryName: "Classics",
		description: "Timeless masterpieces that shaped literature across generations.",
		categoryImage: "https://picsum.photos/seed/bookery-classics/600/450",
	},
	{
		categoryName: "Fantasy",
		description: "Epic realms, intricate magic systems, and mythical adventures.",
		categoryImage: "https://picsum.photos/seed/bookery-fantasy/600/450",
	},
	{
		categoryName: "Mystery",
		description: "Clever whodunits, small-town secrets, and slow-burn investigations.",
		categoryImage: "https://picsum.photos/seed/bookery-mystery/600/450",
	},
	{
		categoryName: "Thriller",
		description: "Fast-paced suspense, psychological twists, and edge-of-your-seat plots.",
		categoryImage: "https://picsum.photos/seed/bookery-thriller/600/450",
	},
];

const CURATED_BOOKS = [
	{
		title: "The Midnight Library",
		author: "Matt Haig",
		genres: ["Fiction"],
		tags: ["uplifting", "philosophical", "second chances", "reflective"],
		bookType: "Paperback",
		originalPrice: 599,
		discountPercent: 20,
		totalRatings: 1840,
		totalStars: 4.5,
		pageCount: 304,
		publishedYear: 2020,
		description:
			"Between life and death lies a library with infinite shelves. Each book offers Nora Seed a chance to try another life she could have lived—and discover what truly makes a life worth living.",
	},
	{
		title: "A Man Called Ove",
		author: "Fredrik Backman",
		genres: ["Fiction"],
		tags: ["heartwarming", "humorous", "found family", "cozy"],
		bookType: "Paperback",
		originalPrice: 499,
		discountPercent: 15,
		totalRatings: 2150,
		totalStars: 4.7,
		pageCount: 337,
		publishedYear: 2012,
		description:
			"Ove is the neighborhood's grumpiest stickler for rules—until a lively young family moves in next door and turns his orderly, solitary world upside down.",
	},
	{
		title: "The Kite Runner",
		author: "Khaled Hosseini",
		genres: ["Fiction"],
		tags: ["emotional", "friendship", "redemption", "historical"],
		bookType: "Paperback",
		originalPrice: 550,
		discountPercent: 18,
		totalRatings: 3420,
		totalStars: 4.8,
		pageCount: 371,
		publishedYear: 2003,
		description:
			"An unforgettable story of friendship, betrayal, and the possibility of redemption set against the shifting history of Afghanistan from the 1970s to modern times.",
	},
	{
		title: "Before the Coffee Gets Cold",
		author: "Toshikazu Kawaguchi",
		genres: ["Fiction"],
		tags: ["cozy", "time travel", "quiet", "japanese"],
		bookType: "Hardcover",
		originalPrice: 699,
		discountPercent: 20,
		totalRatings: 1290,
		totalStars: 4.2,
		pageCount: 272,
		publishedYear: 2015,
		description:
			"Inside a tucked-away Tokyo café, patrons can travel back in time—provided they return before their cup of coffee goes cold.",
	},
	{
		title: "Atomic Habits",
		author: "James Clear",
		genres: ["Non-Fiction"],
		tags: ["habits", "productivity", "self-improvement", "practical"],
		bookType: "Paperback",
		originalPrice: 799,
		discountPercent: 25,
		totalRatings: 4820,
		totalStars: 4.8,
		pageCount: 320,
		publishedYear: 2018,
		description:
			"A practical framework showing how tiny daily changes compound into remarkable results—and how to build good habits while breaking bad ones for good.",
	},
	{
		title: "Deep Work",
		author: "Cal Newport",
		genres: ["Non-Fiction"],
		tags: ["focus", "career", "productivity", "mindset"],
		bookType: "Paperback",
		originalPrice: 599,
		discountPercent: 15,
		totalRatings: 1930,
		totalStars: 4.5,
		pageCount: 296,
		publishedYear: 2016,
		description:
			"Rules for focused success in a distracted world. Learn how cultivating uninterrupted concentration unlocks rare skills and meaningful output.",
	},
	{
		title: "Sapiens: A Brief History of Humankind",
		author: "Yuval Noah Harari",
		genres: ["Non-Fiction"],
		tags: ["history", "science", "thought-provoking", "big ideas"],
		bookType: "Hardcover",
		originalPrice: 999,
		discountPercent: 22,
		totalRatings: 3890,
		totalStars: 4.7,
		pageCount: 464,
		publishedYear: 2014,
		description:
			"A sweeping journey through how Homo sapiens went from insignificant foragers to builders of empires, economies, and artificial intelligence.",
	},
	{
		title: "The Psychology of Money",
		author: "Morgan Housel",
		genres: ["Non-Fiction"],
		tags: ["finance", "investing", "behavior", "accessible"],
		bookType: "Paperback",
		originalPrice: 499,
		discountPercent: 20,
		totalRatings: 3110,
		totalStars: 4.6,
		pageCount: 256,
		publishedYear: 2020,
		description:
			"Nineteen short stories exploring the strange ways people think about money, risk, and wealth—and why behavior beats spreadsheets every time.",
	},
	{
		title: "Book Lovers",
		author: "Emily Henry",
		genres: ["Romance"],
		tags: ["banter", "small town", "witty", "contemporary"],
		bookType: "Paperback",
		originalPrice: 549,
		discountPercent: 20,
		totalRatings: 1460,
		totalStars: 4.4,
		pageCount: 384,
		publishedYear: 2022,
		description:
			"When a cutthroat literary agent escapes to a tiny town in North Carolina, she keeps running into the one brooding book editor she swore she'd avoid.",
	},
	{
		title: "The Love Hypothesis",
		author: "Ali Hazelwood",
		genres: ["Romance"],
		tags: ["fake dating", "academic", "feel-good", "lighthearted"],
		bookType: "Paperback",
		originalPrice: 499,
		discountPercent: 15,
		totalRatings: 1720,
		totalStars: 4.3,
		pageCount: 384,
		publishedYear: 2021,
		description:
			"A Ph.D. candidate's improvised fake-dating experiment with a notoriously stern young professor quickly breaks every scientific rule she swore by.",
	},
	{
		title: "Beach Read",
		author: "Emily Henry",
		genres: ["Romance"],
		tags: ["summer", "rivals to lovers", "beach read", "uplifting"],
		bookType: "Paperback",
		originalPrice: 479,
		discountPercent: 18,
		totalRatings: 1540,
		totalStars: 4.3,
		pageCount: 361,
		publishedYear: 2020,
		description:
			"A romance writer and a literary novelist stuck in creative ruts swap genres for one summer on Lake Michigan—with unexpected sparks.",
	},
	{
		title: "Pride and Prejudice",
		author: "Jane Austen",
		genres: ["Classics", "Romance"],
		tags: ["classic", "wit", "regency", "timeless"],
		bookType: "Hardcover",
		originalPrice: 450,
		discountPercent: 20,
		totalRatings: 4120,
		totalStars: 4.8,
		pageCount: 432,
		publishedYear: 1813,
		description:
			"Sharp social satire and sparkling romance collide as Elizabeth Bennet and the proud Mr. Darcy confront first impressions, class, and their own hearts.",
	},
	{
		title: "To Kill a Mockingbird",
		author: "Harper Lee",
		genres: ["Classics"],
		tags: ["justice", "coming of age", "moral", "timeless"],
		bookType: "Hardcover",
		originalPrice: 520,
		discountPercent: 15,
		totalRatings: 3980,
		totalStars: 4.8,
		pageCount: 336,
		publishedYear: 1960,
		description:
			"Told through the eyes of young Scout Finch, Harper Lee's Pulitzer Prize-winning classic examines courage, empathy, and prejudice in the American South.",
	},
	{
		title: "1984",
		author: "George Orwell",
		genres: ["Classics", "Fiction"],
		tags: ["dystopian", "political", "thought-provoking", "dark"],
		bookType: "Paperback",
		originalPrice: 399,
		discountPercent: 25,
		totalRatings: 4410,
		totalStars: 4.7,
		pageCount: 328,
		publishedYear: 1949,
		description:
			"In a totalitarian world of perpetual surveillance and rewritten history, Winston Smith dares to keep a secret diary and imagine freedom.",
	},
	{
		title: "The Great Gatsby",
		author: "F. Scott Fitzgerald",
		genres: ["Classics"],
		tags: ["jazz age", "ambition", "short", "tragic"],
		bookType: "Paperback",
		originalPrice: 350,
		discountPercent: 20,
		totalRatings: 2890,
		totalStars: 4.3,
		pageCount: 180,
		publishedYear: 1925,
		description:
			"Glittering Long Island parties mask obsession, illusion, and longing in Fitzgerald's razor-sharp portrait of the 1920s American Dream.",
	},
	{
		title: "The Name of the Wind",
		author: "Patrick Rothfuss",
		genres: ["Fantasy"],
		tags: ["magic", "epic", "lyrical", "immersive"],
		bookType: "Hardcover",
		originalPrice: 899,
		discountPercent: 20,
		totalRatings: 2630,
		totalStars: 4.7,
		pageCount: 662,
		publishedYear: 2007,
		description:
			"A legendary wizard living in hiding recounts his true story—from a troupe of traveling performers to a ruthless university of arcane arts.",
	},
	{
		title: "Mistborn: The Final Empire",
		author: "Brandon Sanderson",
		genres: ["Fantasy"],
		tags: ["heist", "magic system", "fast-paced", "rebellion"],
		bookType: "Paperback",
		originalPrice: 699,
		discountPercent: 18,
		totalRatings: 2940,
		totalStars: 4.8,
		pageCount: 541,
		publishedYear: 2006,
		description:
			"In a world where ash falls from the sky and an immortal tyrant rules, a street thief with rare magical powers joins an audacious heist to topple an empire.",
	},
	{
		title: "The Hobbit",
		author: "J.R.R. Tolkien",
		genres: ["Fantasy", "Classics"],
		tags: ["adventure", "cozy", "dragons", "classic"],
		bookType: "Hardcover",
		originalPrice: 650,
		discountPercent: 15,
		totalRatings: 3750,
		totalStars: 4.8,
		pageCount: 310,
		publishedYear: 1937,
		description:
			"Home-loving Bilbo Baggins is swept out of his comfortable hobbit-hole on an unexpected quest with thirteen dwarves to reclaim a dragon-guarded mountain.",
	},
	{
		title: "Six of Crows",
		author: "Leigh Bardugo",
		genres: ["Fantasy"],
		tags: ["heist", "found family", "clever", "action"],
		bookType: "Paperback",
		originalPrice: 599,
		discountPercent: 20,
		totalRatings: 2210,
		totalStars: 4.6,
		pageCount: 465,
		publishedYear: 2015,
		description:
			"Criminal prodigy Kaz Brekker assembles six dangerous outcasts for an impossible heist that could save their city—or get them all killed.",
	},
	{
		title: "The Thursday Murder Club",
		author: "Richard Osman",
		genres: ["Mystery"],
		tags: ["cozy mystery", "witty", "small town", "clever"],
		bookType: "Paperback",
		originalPrice: 549,
		discountPercent: 20,
		totalRatings: 1640,
		totalStars: 4.4,
		pageCount: 382,
		publishedYear: 2020,
		description:
			"Four sharp-minded retirees meet weekly to solve cold cases—until a real murder happens right outside their quiet countryside village.",
	},
	{
		title: "And Then There Were None",
		author: "Agatha Christie",
		genres: ["Mystery", "Classics"],
		tags: ["locked room", "whodunit", "classic", "suspense"],
		bookType: "Paperback",
		originalPrice: 399,
		discountPercent: 15,
		totalRatings: 3290,
		totalStars: 4.7,
		pageCount: 272,
		publishedYear: 1939,
		description:
			"Ten strangers are invited to a secluded island mansion off the coast of Devon. One by one, old secrets resurface and guests begin to vanish.",
	},
	{
		title: "Murder on the Orient Express",
		author: "Agatha Christie",
		genres: ["Mystery"],
		tags: ["winter", "train", "detective", "cozy mystery"],
		bookType: "Paperback",
		originalPrice: 379,
		discountPercent: 15,
		totalRatings: 2780,
		totalStars: 4.6,
		pageCount: 256,
		publishedYear: 1934,
		description:
			"When a snowdrift halts a luxury express train overnight and a passenger is found murdered, detective Hercule Poirot must identify the killer among twelve suspects.",
	},
	{
		title: "The Shadow of the Wind",
		author: "Carlos Ruiz Zafón",
		genres: ["Mystery", "Fiction"],
		tags: ["atmospheric", "gothic", "books about books", "historical"],
		bookType: "Hardcover",
		originalPrice: 749,
		discountPercent: 20,
		totalRatings: 1810,
		totalStars: 4.6,
		pageCount: 487,
		publishedYear: 2001,
		description:
			"In 1945 Barcelona, a young boy chooses a rare novel from the Cemetery of Forgotten Books—drawing him into a decades-old mystery of love and vengeance.",
	},
	{
		title: "The Silent Patient",
		author: "Alex Michaelides",
		genres: ["Thriller"],
		tags: ["twist ending", "psychological", "fast-paced", "gripping"],
		bookType: "Paperback",
		originalPrice: 499,
		discountPercent: 20,
		totalRatings: 3560,
		totalStars: 4.5,
		pageCount: 336,
		publishedYear: 2019,
		description:
			"A famous painter shoots her husband and never speaks another word. One determined psychotherapist becomes obsessed with uncovering her motive.",
	},
	{
		title: "Gone Girl",
		author: "Gillian Flynn",
		genres: ["Thriller", "Mystery"],
		tags: ["dark", "twisty", "psychological", "page-turner"],
		bookType: "Paperback",
		originalPrice: 549,
		discountPercent: 18,
		totalRatings: 3120,
		totalStars: 4.4,
		pageCount: 432,
		publishedYear: 2012,
		description:
			"On their fifth wedding anniversary, Amy Dunne disappears—and every clue in the house begins pointing toward her husband, Nick.",
	},
	{
		title: "The Da Vinci Code",
		author: "Dan Brown",
		genres: ["Thriller"],
		tags: ["fast-paced", "codes", "adventure", "art history"],
		bookType: "Paperback",
		originalPrice: 499,
		discountPercent: 25,
		totalRatings: 4050,
		totalStars: 4.3,
		pageCount: 489,
		publishedYear: 2003,
		description:
			"A murder inside the Louvre sparks a breathless nocturnal chase across Paris and London filled with hidden ciphers, secret societies, and ancient art.",
	},
	{
		title: "The Girl on the Train",
		author: "Paula Hawkins",
		genres: ["Thriller"],
		tags: ["unreliable narrator", "suspense", "gripping", "domestic"],
		bookType: "Paperback",
		originalPrice: 449,
		discountPercent: 15,
		totalRatings: 2340,
		totalStars: 4.1,
		pageCount: 336,
		publishedYear: 2015,
		description:
			"Every morning Rachel watches the same couple from her commuter train window—until the day she sees something shocking and becomes entangled in the investigation.",
	},
	{
		title: "The Alchemist",
		author: "Paulo Coelho",
		genres: ["Fiction", "Classics"],
		tags: ["inspirational", "short", "journey", "uplifting"],
		bookType: "Paperback",
		originalPrice: 399,
		discountPercent: 20,
		totalRatings: 4680,
		totalStars: 4.5,
		pageCount: 208,
		publishedYear: 1988,
		description:
			"A young Andalusian shepherd travels across the desert in search of hidden treasure, learning to listen to his heart along the way.",
	},
	{
		title: "Ikigai",
		author: "Héctor García & Francesc Miralles",
		genres: ["Non-Fiction"],
		tags: ["mindfulness", "japanese", "purpose", "short"],
		bookType: "Hardcover",
		originalPrice: 550,
		discountPercent: 20,
		totalRatings: 2890,
		totalStars: 4.5,
		pageCount: 208,
		publishedYear: 2016,
		description:
			"Lessons from the long-lived residents of Okinawa on finding purpose, joy in daily routines, and staying healthy and curious at every age.",
	},
	{
		title: "Piranesi",
		author: "Susanna Clarke",
		genres: ["Fantasy", "Mystery"],
		tags: ["surreal", "atmospheric", "short", "wonder"],
		bookType: "Hardcover",
		originalPrice: 649,
		discountPercent: 15,
		totalRatings: 1180,
		totalStars: 4.6,
		pageCount: 272,
		publishedYear: 2020,
		description:
			"Inside an endless house of marble halls and crashing tides, Piranesi documents statues and ocean currents—until clues reveal a world beyond his memories.",
	},
];

const seedDB = async () => {
	try {
		const MONGO_URL = process.env.MONGO_URL || "mongodb://localhost:27017/bookery";
		await mongoose.connect(MONGO_URL, { dbName: "bookery-ecommerce-db" });
		console.log("Connected to MongoDB");

		const preserveUsers = process.argv.includes("--keep-users");

		await Category.deleteMany({});
		await Product.deleteMany({});
		if (!preserveUsers) {
			await User.deleteMany({});
		}

		await Category.insertMany(CATEGORIES);
		console.log(`Seeded ${CATEGORIES.length} categories.`);

		const products = CURATED_BOOKS.map((book, idx) => ({
			id: idx + 1,
			...book,
			inStock: true,
			coverImg: `https://picsum.photos/seed/bookery-cover-${idx + 1}/400/600`,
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
		}));

		await Product.insertMany(products);
		console.log(`Seeded ${products.length} realistic books.`);

		if (!preserveUsers) {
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
		}

		console.log("--- Seeding Complete ---");
		process.exit(0);
	} catch (error) {
		console.error("Error seeding database:", error);
		process.exit(1);
	}
};

seedDB();
