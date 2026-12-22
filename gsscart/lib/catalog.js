// lib/catalog.js - products, categories and reviews.
// Shared by the website (routes/shop.js) and the mobile API (routes/api.js),
// so each vulnerability lives in exactly one place.
const { db } = require('../db');
const { withImage } = require('./images');

function listCategories() {
  return db.prepare('SELECT id, name FROM categories ORDER BY name').all();
}

// Returns { products, error }. `error` is the database error message, if any.
function searchProducts(q, categoryId) {
  let sql =
    'SELECT p.id, p.name, p.description, p.price, p.category_id, c.name AS category ' +
    'FROM products p JOIN categories c ON c.id = p.category_id WHERE 1=1';
  if (q) {
    // VULNERABILITY (SQL Injection): the search term is concatenated straight
    // into the SQL string. Try:  q = ') UNION SELECT id, email, password_hash, 0, 0, role FROM users --
    // Patch: use a placeholder:  sql += ' AND (p.name LIKE ? OR p.description LIKE ?)'
    //        and pass `%${q}%` as bound parameters.
    sql += " AND (p.name LIKE '%" + q + "%' OR p.description LIKE '%" + q + "%')";
  }
  const params = [];
  if (categoryId) {
    sql += ' AND p.category_id = ?';
    params.push(categoryId);
  }
  sql += ' ORDER BY p.id';

  try {
    const ratings = ratingSummary();
    return {
      products: db.prepare(sql).all(...params).map((r) => withRating(withImage(r), ratings)),
      error: null,
    };
  } catch (err) {
    // Showing the database error makes the injection easier to learn from.
    return { products: [], error: err.message };
  }
}

function getProduct(id) {
  const product = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.price, p.stock, p.category_id, c.name AS category
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
    )
    .get(id);
  return product ? withRating(withImage(product), ratingSummary()) : product;
}

function getReviews(productId) {
  // The body is returned exactly as stored. It becomes stored XSS where a
  // client renders it as HTML: views/product.ejs on the website, or a
  // WebView/HTML text component in the mobile app.
  return db
    .prepare(
      `SELECT r.id, r.rating, r.body, r.created_at, u.first_name, u.last_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ? ORDER BY r.id DESC`
    )
    .all(productId);
}

// Returns an error message, or null when the review was saved.
function addReview(productId, userId, rating, body) {
  const text = String(body || '').trim().slice(0, 2000);
  if (!text) return 'Review text is required.';
  const stars = Math.min(5, Math.max(1, Number.parseInt(rating, 10) || 5));
  db.prepare('INSERT INTO reviews (product_id, user_id, rating, body) VALUES (?, ?, ?, ?)')
    .run(productId, userId, stars, text);
  return null;
}

// Returns an error message, or the new product id.
function addProduct({ name, description, price, category_id: categoryId }) {
  const n = String(name || '').trim().slice(0, 200);
  const d = String(description || '').trim().slice(0, 2000);
  const p = Number.parseFloat(price);
  const c = Number.parseInt(categoryId, 10);
  if (!n || !d || !Number.isFinite(p) || p < 0 || !db.prepare('SELECT 1 FROM categories WHERE id = ?').get(c)) {
    return { error: 'Name, description, a valid price and a category are required.' };
  }
  const result = db
    .prepare('INSERT INTO products (category_id, name, description, price) VALUES (?, ?, ?, ?)')
    .run(c, n, d, Math.round(p * 100) / 100);
  return { id: Number(result.lastInsertRowid), name: n };
}

// { productId: { avg, count } } for the star ratings on product cards.
function ratingSummary() {
  const out = {};
  for (const r of db.prepare(
    'SELECT product_id, AVG(rating) AS avg, COUNT(*) AS count FROM reviews GROUP BY product_id'
  ).all()) {
    out[r.product_id] = { avg: r.avg, count: r.count };
  }
  return out;
}

// Adds the average star rating and review count the website shows on each product.
function withRating(product, ratings) {
  const r = ratings[product.id];
  return {
    ...product,
    rating_avg: r ? Math.round(r.avg * 10) / 10 : 0,
    review_count: r ? r.count : 0,
  };
}

// ---- Listing for the mobile app: filters, sorting and paging -------------------
// Done on the results of searchProducts() so the search SQL (and its injection
// exercise) stays exactly as it is.
const SORTS = {
  newest: (a, b) => b.id - a.id,
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
  name: (a, b) => String(a.name).localeCompare(String(b.name)),
  rating: (a, b) => b.rating_avg - a.rating_avg || b.review_count - a.review_count,
};

// opts: { sort, minPrice, maxPrice, page, perPage }. Returns { error } or
// { products, total, page, per_page, pages }.
function listProducts(q, categoryId, opts = {}) {
  const found = searchProducts(q, categoryId);
  if (found.error) return { error: found.error };
  let list = found.products;
  const min = Number.parseFloat(opts.minPrice);
  const max = Number.parseFloat(opts.maxPrice);
  if (Number.isFinite(min)) list = list.filter((p) => Number(p.price) >= min);
  if (Number.isFinite(max)) list = list.filter((p) => Number(p.price) <= max);
  if (SORTS[opts.sort]) list = [...list].sort(SORTS[opts.sort]);
  const perPage = Math.min(100, Math.max(1, Number.parseInt(opts.perPage, 10) || 50));
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(pages, Math.max(1, Number.parseInt(opts.page, 10) || 1));
  return { products: list.slice((page - 1) * perPage, page * perPage), total, page, per_page: perPage, pages };
}

// Autocomplete for the search box (uses a bound parameter, so it is not injectable).
function suggest(q) {
  const text = String(q || '').trim().slice(0, 50);
  if (!text) return [];
  return db.prepare('SELECT id, name FROM products WHERE name LIKE ? ORDER BY name LIMIT 8')
    .all(`%${text}%`);
}

// Other products in the same category (same shape as the product list).
function relatedProducts(product, limit = 4) {
  const ratings = ratingSummary();
  return db
    .prepare(
      `SELECT p.id, p.name, p.description, p.price, p.category_id, c.name AS category
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.category_id = ? AND p.id != ? ORDER BY p.id LIMIT ?`
    )
    .all(product.category_id, product.id, limit)
    .map((r) => withRating(withImage(r), ratings));
}

module.exports = {
  SORTS, listProducts, suggest, relatedProducts, withRating,
  listCategories, searchProducts, getProduct, getReviews, addReview, addProduct, ratingSummary,
};
