// routes/cart.js - shopping cart, promo codes and checkout.
// Page:  GET /cart
// API:   POST /api/cart/add, POST /api/cart/remove, POST /api/cart/promo, POST /api/checkout
// These accept HTML form posts (redirect) or JSON (mobile app, JSON response).
// The checkout price manipulation lives in lib/orders.js (placeOrder).
const express = require('express');
const orders = require('../lib/orders');
const { db } = require('../db');
const { requireLogin, flash, wantsJson } = require('../lib/middleware');

const router = express.Router();
router.use(['/cart', '/api/cart', '/api/checkout'], requireLogin);

router.get('/cart', (req, res) => {
  const summary = orders.cartSummary(res.locals.user.id);
  const me = db.prepare('SELECT first_name, last_name, address FROM users WHERE id = ?')
    .get(res.locals.user.id);
  res.render('cart', {
    title: 'Shopping cart',
    ...summary,
    shippingName: `${me.first_name} ${me.last_name}`,
    shippingAddress: me.address || '',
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
  const result = orders.placeOrder(res.locals.user.id, req.body);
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
