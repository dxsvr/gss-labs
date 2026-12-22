// routes/cart.js - shopping cart, promo codes and checkout.
// Page:  GET /cart
// API:   POST /api/cart/add, POST /api/cart/remove, POST /api/cart/promo, POST /api/checkout
const express = require('express');
const { db } = require('../db');
const { requireLogin, flash, wantsJson } = require('../lib/middleware');

const router = express.Router();
router.use(['/cart', '/api/cart', '/api/checkout'], requireLogin);

const money = (n) => Math.round(Number(n) * 100) / 100;

function cartItems(userId) {
  return db
    .prepare(
      `SELECT c.product_id, c.quantity, p.name, p.price
       FROM cart_items c JOIN products p ON p.id = c.product_id
       WHERE c.user_id = ? ORDER BY p.name`
    )
    .all(userId);
}

function discountFor(promo, subtotal) {
  if (!promo) return 0;
  const amount = promo.kind === 'percent' ? (subtotal * promo.value) / 100 : promo.value;
  return money(Math.min(amount, subtotal));
}

router.get('/cart', (req, res) => {
  const items = cartItems(res.locals.user.id);
  const subtotal = money(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
  const code = req.session.promoCode || null;
  const promo = code ? db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(code) : null;
  const discount = discountFor(promo, subtotal);
  const me = db.prepare('SELECT first_name, last_name, address FROM users WHERE id = ?')
    .get(res.locals.user.id);
  res.render('cart', {
    title: 'Shopping cart',
    items, subtotal, discount, promo,
    total: money(subtotal - discount),
    shippingName: `${me.first_name} ${me.last_name}`,
    shippingAddress: me.address || '',
  });
});

router.post('/api/cart/add', (req, res) => {
  const productId = Number.parseInt(req.body.product_id, 10);
  const quantity = Math.min(99, Math.max(1, Number.parseInt(req.body.quantity, 10) || 1));
  const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(productId);
  if (!product) {
    if (wantsJson(req)) return res.status(404).json({ error: 'Product not found' });
    flash(req, 'error', 'Product not found.');
    return res.redirect('/');
  }
  db.prepare(
    `INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
     ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = MIN(99, quantity + excluded.quantity)`
  ).run(res.locals.user.id, productId, quantity);
  if (wantsJson(req)) return res.json({ ok: true });
  flash(req, 'success', `Added ${product.name} to your cart.`);
  res.redirect('/cart');
});

router.post('/api/cart/remove', (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?')
    .run(res.locals.user.id, Number.parseInt(req.body.product_id, 10));
  if (wantsJson(req)) return res.json({ ok: true });
  res.redirect('/cart');
});

router.post('/api/cart/promo', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const promo = db.prepare('SELECT code FROM promo_codes WHERE code = ?').get(code);
  if (promo) {
    req.session.promoCode = promo.code;
    flash(req, 'success', `Promo code ${promo.code} applied.`);
  } else {
    delete req.session.promoCode;
    flash(req, 'error', 'That promo code is not valid.');
  }
  if (wantsJson(req)) return res.status(promo ? 200 : 400).json({ ok: Boolean(promo) });
  res.redirect('/cart');
});

router.post('/api/checkout', (req, res) => {
  const userId = res.locals.user.id;
  const shippingName = String(req.body.shipping_name || '').trim().slice(0, 200);
  const shippingAddress = String(req.body.shipping_address || '').trim().slice(0, 500);

  // VULNERABILITY (Business logic / price manipulation): prices, quantities
  // and the discount are taken from the POST body (hidden fields in the cart
  // form) instead of the database. Change items[0][price] to 0.01 or
  // discount to 9999 in the browser dev tools or an intercepting proxy.
  // Patch: load the cart with cartItems(userId), use p.price from the
  //        database, and recompute the discount with discountFor() from the
  //        promo code stored in the session. Never trust totals from the client.
  const posted = Array.isArray(req.body.items) ? req.body.items
    : Object.values(req.body.items || {});
  const items = posted
    .map((i) => ({
      product_id: Number.parseInt(i.product_id, 10),
      price: Number.parseFloat(i.price),
      quantity: Number.parseInt(i.quantity, 10),
    }))
    .filter((i) => i.product_id && Number.isFinite(i.price) && i.quantity > 0)
    .slice(0, 50);
  const discount = money(Number.parseFloat(req.body.discount) || 0);

  if (items.length === 0 || !shippingName || !shippingAddress) {
    if (wantsJson(req)) return res.status(400).json({ error: 'Cart and shipping details are required' });
    flash(req, 'error', 'Your cart is empty or the shipping details are missing.');
    return res.redirect('/cart');
  }

  const subtotal = money(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
  const total = money(subtotal - discount);
  const getName = db.prepare('SELECT name FROM products WHERE id = ?');

  db.exec('BEGIN');
  let orderId;
  try {
    orderId = Number(
      db.prepare(
        `INSERT INTO orders (user_id, subtotal, discount, total, promo_code, shipping_name, shipping_address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, subtotal, discount, total, req.session.promoCode || null,
        shippingName, shippingAddress).lastInsertRowid
    );
    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    for (const i of items) {
      const row = getName.get(i.product_id);
      insertItem.run(orderId, i.product_id, row ? row.name : `Product #${i.product_id}`,
        money(i.price), i.quantity);
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  delete req.session.promoCode;

  if (wantsJson(req)) return res.status(201).json({ order_id: orderId, total });
  flash(req, 'success', 'Thank you! Your order has been placed.');
  res.redirect(`/orders/${orderId}`);
});

module.exports = router;
