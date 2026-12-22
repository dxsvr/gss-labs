// routes/api.js - read endpoints and reviews/admin for the mobile app (JSON).
// Login, register, logout are in routes/auth.js; cart and checkout in routes/cart.js.
//
// Every request needs the lab key header (X-Lab-Key). Endpoints marked
// [login] also need  Authorization: Bearer <token>  from POST /api/login.
const express = require('express');
const catalog = require('../lib/catalog');
const orders = require('../lib/orders');
const { requireLogin, adminClaimed } = require('../lib/middleware');

const router = express.Router();

const toId = (v) => Number.parseInt(v, 10);

// GET /api - list of endpoints, handy while building the app
router.get('/api', (req, res) => {
  res.json({
    name: 'GSSCart API',
    auth: 'POST /api/login -> token; then send Authorization: Bearer <token>. Always send X-Lab-Key.',
    endpoints: [
      'POST /api/register', 'POST /api/login', 'POST /api/logout', 'GET /api/me [login]',
      'GET /api/categories', 'GET /api/products?q=&category=', 'GET /api/products/:id',
      'POST /api/products/:id/reviews [login]',
      'GET /api/cart [login]', 'POST /api/cart/add [login]', 'POST /api/cart/remove [login]',
      'POST /api/cart/update [login]', 'POST /api/cart/promo [login]', 'POST /api/cart/promo/remove [login]', 'POST /api/checkout [login]',
      'GET /api/profile?id= [login]', 'GET /api/orders [login]', 'GET /api/orders/:id [login]',
      'GET /api/admin/users [admin]', 'GET /api/admin/products [admin]', 'POST /api/admin/products [admin]',
    ],
  });
});

router.get('/api/me', requireLogin, (req, res) => {
  res.json({ user: orders.getProfile(res.locals.user.id) });
});

// ---- Catalog ----------------------------------------------------------------

router.get('/api/categories', (req, res) => {
  res.json({ categories: catalog.listCategories() });
});

// Same SQL injection as the website search (lib/catalog.js).
router.get('/api/products', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const { products, error } = catalog.searchProducts(q, toId(req.query.category) || null);
  if (error) return res.status(400).json({ error: `Search error: ${error}` });
  res.json({ query: q, products });
});

router.get('/api/products/:id', (req, res) => {
  const product = catalog.getProduct(toId(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  // Review bodies are raw user input (stored XSS if the app renders them as HTML).
  res.json({ product, reviews: catalog.getReviews(product.id) });
});

router.post('/api/products/:id/reviews', requireLogin, (req, res) => {
  const product = catalog.getProduct(toId(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const error = catalog.addReview(product.id, res.locals.user.id, req.body.rating, req.body.body);
  if (error) return res.status(400).json({ error });
  res.status(201).json({ reviews: catalog.getReviews(product.id) });
});

// ---- Cart (add/remove/promo/checkout are in routes/cart.js) ------------------

router.get('/api/cart', requireLogin, (req, res) => {
  res.json(orders.cartSummary(res.locals.user.id));
});

// ---- Account and orders -----------------------------------------------------

router.get('/api/profile', requireLogin, (req, res) => {
  // VULNERABILITY (IDOR): ?id= is not checked against the token's user.
  // Try GET /api/profile?id=1 with alice's token.
  // Patch: always use res.locals.user.id.
  const id = toId(req.query.id) || res.locals.user.id;
  const profile = orders.getProfile(id);
  if (!profile) return res.status(404).json({ error: 'User not found' });
  res.json({ profile, orders: orders.listOrders(id) });
});

router.get('/api/orders', requireLogin, (req, res) => {
  res.json({ orders: orders.listOrders(res.locals.user.id) });
});

router.get('/api/orders/:id', requireLogin, (req, res) => {
  // VULNERABILITY (IDOR): any token can read any order. Try /api/orders/1 as bob.
  // Patch: return 404 unless order.user_id === res.locals.user.id.
  const order = orders.getOrder(toId(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json({ order });
});

// ---- Admin ------------------------------------------------------------------

// Broken access control: adminClaimed() trusts the X-User-Role header or the
// role cookie (lib/middleware.js).
router.use('/api/admin', (req, res, next) => {
  if (adminClaimed(req)) return next();
  return res.status(403).json({ error: 'Admins only' });
});

router.get('/api/admin/users', (req, res) => {
  res.json({ users: orders.listUsers() });
});

router.get('/api/admin/products', (req, res) => {
  res.json({ products: catalog.searchProducts('', null).products.reverse() }); // newest first, like the website
});

router.post('/api/admin/products', (req, res) => {
  const result = catalog.addProduct(req.body);
  if (result.error) return res.status(400).json({ error: result.error });
  res.status(201).json({ product: catalog.getProduct(result.id) });
});

module.exports = router;
