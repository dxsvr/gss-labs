// routes/shop.js - website: catalog, search, product pages and reviews.
// Queries (and the search SQL injection) are in lib/catalog.js.
const express = require('express');
const catalog = require('../lib/catalog');
const account = require('../lib/account');
const { requireLogin, flash } = require('../lib/middleware');

const router = express.Router();

// GET /?q=...&category=...  - homepage, search and category filter
router.get('/', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const categoryId = Number.parseInt(req.query.category, 10) || null;
  const { products, error } = catalog.searchProducts(q, categoryId);
  // Reflected XSS: views/home.ejs prints q unescaped.
  res.render('home', {
    title: 'GSSCart', q, categoryId, categories: catalog.listCategories(), products, error,
    ratings: catalog.ratingSummary(), activeNav: !q && !categoryId ? 'home' : '',
  });
});

// GET /product/:id - product page with reviews
router.get('/product/:id', (req, res, next) => {
  const product = catalog.getProduct(Number.parseInt(req.params.id, 10));
  if (!product) return next();
  res.render('product', {
    title: product.name, product, reviews: catalog.getReviews(product.id),
    saved: res.locals.user ? account.inWishlist(res.locals.user.id, product.id) : false,
  });
});

// POST /product/:id/reviews - logged-in users post a review
router.post('/product/:id/reviews', requireLogin, (req, res, next) => {
  const product = catalog.getProduct(Number.parseInt(req.params.id, 10));
  if (!product) return next();
  // Stored as-is; views/product.ejs renders it unescaped (stored XSS).
  const error = catalog.addReview(product.id, res.locals.user.id, req.body.rating, req.body.body);
  flash(req, error ? 'error' : 'success', error || 'Thanks for your review!');
  res.redirect(`/product/${product.id}`);
});

module.exports = router;
