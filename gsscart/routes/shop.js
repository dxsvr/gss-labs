// routes/shop.js - catalog, search, product pages and reviews.
const express = require('express');
const { db } = require('../db');
const { requireLogin, flash } = require('../lib/middleware');

const router = express.Router();

// GET /?q=...&category=...  - homepage, search and category filter
router.get('/', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const categoryId = Number.parseInt(req.query.category, 10) || null;
  const categories = db.prepare('SELECT id, name FROM categories ORDER BY name').all();

  let sql =
    'SELECT p.id, p.name, p.description, p.price, c.name AS category ' +
    'FROM products p JOIN categories c ON c.id = p.category_id WHERE 1=1';
  if (q) {
    // VULNERABILITY (SQL Injection): the search term is concatenated straight
    // into the SQL string. Try:  q = ') UNION SELECT id, email, password_hash, 0, role FROM users --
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

  let products = [];
  let error = null;
  try {
    products = db.prepare(sql).all(...params);
  } catch (err) {
    // Showing the database error makes the injection easier to learn from.
    error = err.message;
  }

  res.render('home', { title: 'GSSCart', q, categoryId, categories, products, error });
});

// GET /product/:id - product page with reviews
router.get('/product/:id', (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10);
  const product = db
    .prepare(
      'SELECT p.*, c.name AS category FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?'
    )
    .get(id);
  if (!product) return next();
  const reviews = db
    .prepare(
      `SELECT r.rating, r.body, r.created_at, u.first_name, u.last_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ? ORDER BY r.id DESC`
    )
    .all(id);
  res.render('product', { title: product.name, product, reviews });
});

// POST /product/:id/reviews - logged-in users post a review
router.post('/product/:id/reviews', requireLogin, (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) return next();
  const body = String(req.body.body || '').trim().slice(0, 2000);
  const rating = Math.min(5, Math.max(1, Number.parseInt(req.body.rating, 10) || 5));
  if (!body) {
    flash(req, 'error', 'Review text is required.');
    return res.redirect(`/product/${id}`);
  }
  // The review is stored as-is. It becomes dangerous when it is rendered
  // unescaped in views/product.ejs (stored XSS).
  db.prepare('INSERT INTO reviews (product_id, user_id, rating, body) VALUES (?, ?, ?, ?)')
    .run(id, res.locals.user.id, rating, body);
  flash(req, 'success', 'Thanks for your review!');
  res.redirect(`/product/${id}`);
});

module.exports = router;
