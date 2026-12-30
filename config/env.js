const getJwtSecret = () => process.env.JWT_SECRET || process.env.SECRET_KEY;

const validateEnv = () => {
	if (!getJwtSecret()) {
		console.error("FATAL ERROR: JWT_SECRET is not defined in .env file");
		process.exit(1);
	}
	if (!process.env.MONGO_URL) {
		console.error("FATAL ERROR: MONGO_URL is not defined in .env file");
		process.exit(1);
	}
};

module.exports = { getJwtSecret, validateEnv };
