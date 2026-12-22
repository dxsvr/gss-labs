// routes/account.js - website: profile and order receipts.
const express = require('express');
const orders = require('../lib/orders');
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
  const profile = orders.getProfile(id);
  if (!profile) return next();
  res.render('profile', { title: 'My account', profile, orders: orders.listOrders(id) });
});

// GET /orders/:id - order receipt
router.get('/orders/:id', requireLogin, (req, res, next) => {
  // VULNERABILITY (IDOR): any logged-in user can read any order by changing
  // the number in the URL. Try /orders/1 and /orders/2.
  // Patch: only return the order when order.user_id === res.locals.user.id,
  //        otherwise 404.
  const order = orders.getOrder(Number.parseInt(req.params.id, 10));
  if (!order) return next();
  res.render('order', { title: `Order #${order.id}`, order, items: order.items });
});

module.exports = router;
