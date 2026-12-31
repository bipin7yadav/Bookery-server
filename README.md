# Bookery-server

Backend REST API for **Booknook (Bookery)** — an AI-powered online bookstore built with **Node.js**, **Express**, **MongoDB Atlas**, and **Mongoose**.

> **Frontend repository:** [Bookery](https://github.com/bipin7yadav/Bookery)

---

## Tech Stack

- **Runtime & Framework:** Node.js (v20+ recommended), Express 4
- **Database:** MongoDB Atlas + Mongoose 6 (`bookery-ecommerce-db`)
- **Auth & Security:** JWT (`Bearer` and legacy raw token support), `bcryptjs`, `helmet`, `express-rate-limit`, configurable CORS
- **AI Layer:** Gemini REST API via native `fetch` (optional `GEMINI_API_KEY`) with deterministic catalog fallbacks

---

## Folder Structure

```text
Bookery-server/
├── index.js                 # App entry: env checks, helmet, CORS, rate limiters, routes, error handlers, DB connect
├── seed.js                  # Seeds 100 real books & 7 categories from data/books.json (preserves users/orders by default)
├── .env.example             # Safe environment variable template
├── config/
│   └── env.js               # Centralized getJwtSecret() & validateEnv()
├── data/
│   ├── books-catalog.json   # Source catalog metadata (100 curated real books + 7 genres)
│   └── books.json           # Verified catalog with Open Library covers & Unsplash banners
├── middlewares/
│   ├── verifyAuth.js        # JWT verification (Bearer <token> or raw token)
│   └── isAdmin.js           # Admin role guard (403 unless user.role === "admin")
├── models/
│   ├── category.model.js
│   ├── product.model.js     # Includes tags, pageCount, publishedYear, optional embedding & cached aiInsights
│   └── user.model.js        # Unique lowercase email, role, embedded cart/wishlist/address/orders
├── controllers/             # auth, categories, products, cart, wishlist, addresses, orders, ai
├── routes/                  # index, auth, categories, products, users, ai (mounted under /api)
├── services/
│   └── ai.service.js        # Gemini client, embeddings, vector similarity, scoring & fallbacks
└── scripts/
    ├── fetch-real-covers.js     # Resolves & verifies real cover URLs into data/books.json
    └── generate-embeddings.js   # Batch-generates Product.embedding vectors (--force supported)
```

---

## REST API Endpoints

Base URL locally: `http://localhost:5000/api` (health check at `GET /`).

### Auth (`/api/auth`, rate-limited)
- `POST /api/auth/signup` — Register user (accepts `{ data: {...} }` or flat body)
- `POST /api/auth/login` — Authenticate and return `{ message, user: { token, ... } }`

### Categories (`/api/categories`)
- `GET /api/categories` — List all categories
- `GET /api/categories/:categoryId` — Get single category
- `POST /api/categories` — Create category *(Admin: `verifyAuth` + `isAdmin`)*

### Products (`/api/products`)
- `GET /api/products` — List books (optional `?search=&genre=&minPrice=&maxPrice=&sort=&inStock=&page=&limit=`)
- `GET /api/products/:productId/similar` — Similar books (vector similarity or genre/tag/author fallback)
- `GET /api/products/:productId` — Single book details (`ObjectId` validated)
- `POST /api/products` — Create book *(Admin: `verifyAuth` + `isAdmin`)*

### Users (`/api/users`, protected by `verifyAuth`)
- **Cart**
  - `GET /api/users/cart` — Fetch cart items + server-computed `summary`
  - `POST /api/users/cart` — Canonical DB lookup; deduplicates & increments `qty`
  - `POST /api/users/cart/move-to-wishlist/:productId` — Atomic move cart → wishlist
  - `POST /api/users/cart/:productId` — Update quantity (`increment` / `decrement`; removes at `qty === 1`)
  - `DELETE /api/users/cart/:productId` — Remove item
  - `GET /api/users/cart/clear` & `DELETE /api/users/cart` — Clear cart
- **Wishlist**
  - `GET /api/users/wishlist` — Fetch wishlist
  - `POST /api/users/wishlist` — Add book (idempotent)
  - `POST /api/users/wishlist/move-to-cart/:productId` — Atomic move wishlist → cart
  - `POST /api/users/wishlist/move-all-to-cart` — Atomic move of all in-stock items → cart
  - `DELETE /api/users/wishlist/:productId` — Remove book
- **Addresses**
  - `GET /api/users/addresses` — List saved addresses
  - `POST /api/users/addresses` — Create address
  - `POST /api/users/addresses/:addressId` — Update address
  - `DELETE /api/users/addresses/:addressId` — Delete address
- **Orders**
  - `GET /api/users/orders` — List user orders
  - `POST /api/users/orders` — Create order

### AI & Smart Discovery (`/api/ai`, rate-limited)
- `POST /api/ai/recommend` — Natural-language Book Concierge recommendations from real catalog
- `GET /api/ai/search?q=...&limit=...` — Semantic / vector / keyword fallback search
- `GET /api/ai/insights/:productId` — Cached AI Book Brief (`summary`, `bestFor`, `themes`)
- `GET /api/ai/for-you?limit=...` — Personalized picks *(protected by `verifyAuth`)*
- `POST /api/ai/book-explorer` — Explore any book (in-store or external) with spoiler levels & follow-up Q&A
- `POST /api/ai/book-requests` — Log a request for an out-of-catalog book
- `POST /api/ai/compare` — Compare 2 books side-by-side
- `POST /api/ai/roadmap` — Generate a step-by-step reading roadmap
- `POST /api/ai/cart-companion` — Suggest companion reads based on cart items

---

## Environment Variables

Copy `.env.example` to `.env`:

```env
PORT=5000
MONGO_URL=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?appName=Cluster0
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_URL=http://localhost:3000
NODE_ENV=development

# Optional AI configuration (Gemini REST API)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_EMBEDDING_MODEL=gemini-embedding-001

# Optional MongoDB Atlas Vector Search index name on products.embedding
ATLAS_VECTOR_INDEX=
```

*(Legacy `SECRET_KEY` is still accepted as a fallback in `config/env.js` if `JWT_SECRET` is unset.)*

---

## Running Locally

```bash
npm install
npm start       # production (node index.js)
npm run dev     # development (nodemon index.js)
```

### Utility Scripts
```bash
# Refresh verified Open Library / Google Books cover URLs into data/books.json
node scripts/fetch-real-covers.js

# Seed 100 books & 7 categories while preserving existing users & orders
# (pass --reset-users for a full wipe, or --clear-carts to clear carts/wishlists)
node seed.js

# Generate & store Gemini embeddings (gemini-embedding-001, 3072 dims)
node scripts/generate-embeddings.js --force
```

---

## Deploying on Render

- **Build Command:** `npm install`
- **Start Command:** `npm start` *(do not rely on `Procfile`, which is outdated with `web nodemon src/index.js`)*
- **Environment Variables:** `MONGO_URL`, `JWT_SECRET`, `CLIENT_URL`, and optional `GEMINI_API_KEY` / `GEMINI_MODEL` / `GEMINI_EMBEDDING_MODEL` / `ATLAS_VECTOR_INDEX`
- Make sure MongoDB Atlas **Network Access** allows connections from Render (`0.0.0.0/0` for dynamic outbound IPs).

---

## License

Licensed under the [ISC License](./LICENSE).
