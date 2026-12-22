// routes/account.js - profile and order receipts.
const express = require('express');
const { db } = require('../db');
const { requireLogin } = require('../lib/middleware');

const router = express.Router();

// GET /profile            - your own profile and order history
// GET /profile?id=<n>     - someone else's (IDOR)
router.get('/profile', requireLogin, (req, res, next) => {
  // VULNERABILITY (IDOR): the id comes from the query string and is never
  // compared with the logged-in user. Try /profile?id=1 as alice.
  // Patch: ignore req.query.id and always use res.locals.user.id (or allow
  //        other ids only for a server-verified admin).
  const id = Number.parseInt(req.query.id, 10) || res.locals.user.id;

  const profile = db
    .prepare(
      'SELECT id, email, first_name, last_name, phone, address, role, created_at FROM users WHERE id = ?'
    )
    .get(id);
  if (!profile) return next();
  const orders = db
    .prepare('SELECT id, total, status, created_at FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(id);
  res.render('profile', { title: 'My account', profile, orders });
});

// GET /orders/:id - order receipt
router.get('/orders/:id', requireLogin, (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10);

  // VULNERABILITY (IDOR): any logged-in user can read any order by changing
  // the number in the URL. Try /orders/1 and /orders/2.
  // Patch: 'SELECT ... FROM orders WHERE id = ? AND user_id = ?' with
  //        res.locals.user.id, and return 404 when nothing matches.
  const order = db
    .prepare(
      `SELECT o.*, u.email, u.first_name, u.last_name
       FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
    )
    .get(id);
  if (!order) return next();
  const items = db
    .prepare('SELECT name, price, quantity FROM order_items WHERE order_id = ?')
    .all(id);
  res.render('order', { title: `Order #${order.id}`, order, items });
});

module.exports = router;
