// routes/cart.js - shopping cart, promo codes and checkout.
// Page:  GET /cart
// API:   POST /api/cart/add|remove|update, POST /api/cart/promo, POST /api/cart/promo/remove, POST /api/checkout
// These accept HTML form posts (redirect) or JSON (mobile app, JSON response).
// The checkout price manipulation lives in lib/orders.js (placeOrder).
const express = require('express');
const orders = require('../lib/orders');
const account = require('../lib/account');
const { db } = require('../db');
const { requireLogin, flash, wantsJson } = require('../lib/middleware');

const router = express.Router();
router.use(['/cart', '/api/cart', '/api/checkout'], requireLogin);

router.get('/cart', (req, res) => {
  const summary = orders.cartSummary(res.locals.user.id);
  const me = db.prepare('SELECT first_name, last_name, address FROM users WHERE id = ?')
    .get(res.locals.user.id);
  const addresses = account.listAddresses(res.locals.user.id);
  const def = addresses.find((a) => a.is_default);
  res.render('cart', {
    title: 'Shopping cart',
    ...summary,
    addresses,
    formatAddress: account.formatAddress,
    shippingName: def ? def.name : `${me.first_name} ${me.last_name}`,
    shippingAddress: def ? account.formatAddress(def) : me.address || '',
  });
});

router.post('/api/cart/add', (req, res) => {
  const name = orders.addToCart(res.locals.user.id,
    Number.parseInt(req.body.product_id, 10), req.body.quantity);
  if (wantsJson(req)) {
    if (!name) return res.status(404).json({ error: 'Product not found' });
    return res.json(orders.cartSummary(res.locals.user.id));
  }
  flash(req, name ? 'success' : 'error', name ? `Added ${name} to your cart.` : 'Product not found.');
  res.redirect(name ? '/cart' : '/');
});

router.post('/api/cart/remove', (req, res) => {
  orders.removeFromCart(res.locals.user.id, req.body.product_id);
  if (wantsJson(req)) return res.json(orders.cartSummary(res.locals.user.id));
  res.redirect('/cart');
});

router.post('/api/cart/update', (req, res) => {
  const qty = Number.parseInt(req.body.quantity, 10);
  if (!Number.isFinite(qty) || qty < 0) {
    if (wantsJson(req)) return res.status(400).json({ error: 'Quantity must be a number, 0 or more.' });
    flash(req, 'error', 'Quantity must be a number, 0 or more.');
    return res.redirect('/cart');
  }
  const ok = orders.setCartQuantity(res.locals.user.id, req.body.product_id, req.body.quantity);
  if (wantsJson(req)) {
    if (!ok) return res.status(404).json({ error: 'That item is not in your cart.' });
    return res.json(orders.cartSummary(res.locals.user.id));
  }
  if (!ok) flash(req, 'error', 'That item is not in your cart.');
  res.redirect('/cart');
});

router.post('/api/cart/promo/remove', (req, res) => {
  orders.clearPromo(res.locals.user.id);
  if (wantsJson(req)) return res.json(orders.cartSummary(res.locals.user.id));
  res.redirect('/cart');
});

router.post('/api/cart/promo', (req, res) => {
  const code = orders.applyPromo(res.locals.user.id, req.body.code);
  if (wantsJson(req)) {
    if (!code) return res.status(400).json({ error: 'That promo code is not valid.' });
    return res.json(orders.cartSummary(res.locals.user.id));
  }
  flash(req, code ? 'success' : 'error', code ? `Promo code ${code} applied.` : 'That promo code is not valid.');
  res.redirect('/cart');
});

router.post('/api/checkout', (req, res) => {
  // Optional: ship to a saved address. Fills the shipping fields the app did not send.
  const body = { ...req.body };
  if (body.address_id && (!body.shipping_name || !body.shipping_address)) {
    const saved = account.getAddress(res.locals.user.id, body.address_id);
    if (saved) {
      body.shipping_name = body.shipping_name || saved.name;
      body.shipping_address = body.shipping_address || account.formatAddress(saved);
    }
  }
  const result = orders.placeOrder(res.locals.user.id, body);
  if (result.error) {
    if (wantsJson(req)) return res.status(400).json({ error: result.error });
    flash(req, 'error', result.error);
    return res.redirect('/cart');
  }
  if (wantsJson(req)) return res.status(201).json({ order_id: result.orderId, total: result.total });
  flash(req, 'success', 'Thank you! Your order has been placed.');
  res.redirect(`/orders/${result.orderId}`);
});

module.exports = router;
