// routes/api.js - read endpoints and reviews/admin for the mobile app (JSON).
// Login, register, logout are in routes/auth.js; cart and checkout in routes/cart.js.
//
// Every request needs the lab key header (X-Lab-Key). Endpoints marked
// [login] also need  Authorization: Bearer <token>  from POST /api/login.
const express = require('express');
const catalog = require('../lib/catalog');
const orders = require('../lib/orders');
const account = require('../lib/account');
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
      'GET /api/home', 'GET /api/search/suggest?q=',
      'GET /api/categories', 'GET /api/products?q=&category=&sort=&min_price=&max_price=&page=&per_page=',
      'GET /api/products/:id',
      'POST /api/products/:id/reviews [login]',
      'GET /api/cart [login]', 'POST /api/cart/add [login]', 'POST /api/cart/remove [login]',
      'POST /api/cart/update [login]', 'POST /api/cart/promo [login]', 'POST /api/cart/promo/remove [login]', 'POST /api/checkout [login]',
      'GET /api/profile?id= [login]', 'GET /api/orders [login]', 'GET /api/orders/:id [login]',
      'POST /api/orders/:id/cancel [login]', 'POST /api/orders/:id/reorder [login]',
      'PUT /api/me [login]', 'POST /api/me/password [login]',
      'GET /api/addresses [login]', 'POST /api/addresses [login]', 'PUT /api/addresses/:id [login]',
      'DELETE /api/addresses/:id [login]', 'POST /api/addresses/:id/default [login]',
      'GET /api/wishlist [login]', 'POST /api/wishlist [login]', 'DELETE /api/wishlist/:product_id [login]',
      'GET /api/admin/users [admin]', 'GET /api/admin/products [admin]', 'POST /api/admin/products [admin]',
    ],
  });
});

router.get('/api/me', requireLogin, (req, res) => {
  res.json({ user: orders.getProfile(res.locals.user.id) });
});

router.put('/api/me', requireLogin, (req, res) => {
  const result = account.updateProfile(res.locals.user.id, req.body);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ user: orders.getProfile(res.locals.user.id) });
});

router.post('/api/me/password', requireLogin, (req, res) => {
  const error = account.changePassword(res.locals.user.id, req.body.current_password, req.body.new_password);
  if (error) return res.status(400).json({ error });
  res.json({ ok: true });
});

// ---- Home feed and search ----------------------------------------------------

router.get('/api/home', (req, res) => {
  const { products } = catalog.searchProducts('', null);
  const sorted = (name) => [...products].sort(catalog.SORTS[name]);
  res.json({
    categories: catalog.listCategories(),
    new_arrivals: sorted('newest').slice(0, 4),
    top_rated: sorted('rating').filter((p) => p.review_count > 0).slice(0, 4),
    promotions: orders.listPromos(),
  });
});

router.get('/api/search/suggest', (req, res) => {
  res.json({ suggestions: catalog.suggest(req.query.q) });
});

// ---- Catalog ----------------------------------------------------------------

router.get('/api/categories', (req, res) => {
  res.json({ categories: catalog.listCategories() });
});

// Same SQL injection as the website search (lib/catalog.js): `q` goes into the query.
// Extra options: sort=newest|price_asc|price_desc|name|rating, min_price, max_price,
// page, per_page (default 50, at most 100).
router.get('/api/products', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
  if (sort && !catalog.SORTS[sort]) {
    return res.status(400).json({ error: `Unknown sort. Use one of: ${Object.keys(catalog.SORTS).join(', ')}.` });
  }
  const result = catalog.listProducts(q, toId(req.query.category) || null, {
    sort, minPrice: req.query.min_price, maxPrice: req.query.max_price,
    page: req.query.page, perPage: req.query.per_page,
  });
  if (result.error) return res.status(400).json({ error: `Search error: ${result.error}` });
  res.json({ query: q, ...result });
});

router.get('/api/products/:id', (req, res) => {
  const product = catalog.getProduct(toId(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  // Review bodies are raw user input (stored XSS if the app renders them as HTML).
  const body = { product, reviews: catalog.getReviews(product.id), related: catalog.relatedProducts(product) };
  if (res.locals.user) body.in_wishlist = account.inWishlist(res.locals.user.id, product.id);
  res.json(body);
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

router.post('/api/orders/:id/cancel', requireLogin, (req, res) => {
  const result = orders.cancelOrder(res.locals.user.id, toId(req.params.id));
  if (result.notFound) return res.status(404).json({ error: 'Order not found' });
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ order: orders.getOrder(toId(req.params.id)) });
});

router.post('/api/orders/:id/reorder', requireLogin, (req, res) => {
  const result = orders.reorder(res.locals.user.id, toId(req.params.id));
  if (result.notFound) return res.status(404).json({ error: 'Order not found' });
  res.json({ ...orders.cartSummary(res.locals.user.id), added: result.added, skipped: result.skipped });
});

// ---- Address book (checks ownership on every call) ----------------------------

router.get('/api/addresses', requireLogin, (req, res) => {
  res.json({ addresses: account.listAddresses(res.locals.user.id) });
});

router.post('/api/addresses', requireLogin, (req, res) => {
  const result = account.saveAddress(res.locals.user.id, req.body);
  if (result.error) return res.status(400).json({ error: result.error });
  res.status(201).json({ address: result.address, addresses: account.listAddresses(res.locals.user.id) });
});

router.put('/api/addresses/:id', requireLogin, (req, res) => {
  const result = account.saveAddress(res.locals.user.id, req.body, toId(req.params.id));
  if (result.notFound) return res.status(404).json({ error: 'Address not found' });
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ address: result.address, addresses: account.listAddresses(res.locals.user.id) });
});

router.delete('/api/addresses/:id', requireLogin, (req, res) => {
  if (!account.deleteAddress(res.locals.user.id, toId(req.params.id))) {
    return res.status(404).json({ error: 'Address not found' });
  }
  res.json({ addresses: account.listAddresses(res.locals.user.id) });
});

router.post('/api/addresses/:id/default', requireLogin, (req, res) => {
  if (!account.makeDefaultAddress(res.locals.user.id, toId(req.params.id))) {
    return res.status(404).json({ error: 'Address not found' });
  }
  res.json({ addresses: account.listAddresses(res.locals.user.id) });
});

// ---- Wishlist -----------------------------------------------------------------

router.get('/api/wishlist', requireLogin, (req, res) => {
  res.json({ items: account.listWishlist(res.locals.user.id) });
});

router.post('/api/wishlist', requireLogin, (req, res) => {
  if (!account.addToWishlist(res.locals.user.id, req.body.product_id)) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.status(201).json({ items: account.listWishlist(res.locals.user.id) });
});

router.delete('/api/wishlist/:product_id', requireLogin, (req, res) => {
  account.removeFromWishlist(res.locals.user.id, req.params.product_id);
  res.json({ items: account.listWishlist(res.locals.user.id) });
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
