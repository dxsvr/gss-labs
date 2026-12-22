// routes/account.js - website: profile and order receipts.
const express = require('express');
const orders = require('../lib/orders');
const account = require('../lib/account');
const catalog = require('../lib/catalog');
const { db } = require('../db');
const { requireLogin, flash } = require('../lib/middleware');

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
  res.render('profile', {
    title: 'My account', section: 'overview', profile, orders: orders.listOrders(id),
    addresses: id === res.locals.user.id ? account.listAddresses(id) : [],
  });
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

// ---- Account settings (properly secured: always the logged-in user's own data) ----
// These pages share the sidebar in views/partials/account-nav.ejs.
const uid = (res) => res.locals.user.id;
const back = (res, to) => res.redirect(to);

router.get('/account/edit', requireLogin, (req, res) => {
  const me = db.prepare('SELECT id, email, first_name, last_name, phone, address FROM users WHERE id = ?').get(uid(res));
  res.render('account-edit', { title: 'Edit profile', section: 'edit', me });
});

router.post('/account/edit', requireLogin, (req, res) => {
  const result = account.updateProfile(uid(res), req.body);
  if (result.error) { flash(req, 'error', result.error); return back(res, '/account/edit'); }
  flash(req, 'success', 'Your details were saved.');
  back(res, '/profile');
});

router.get('/account/password', requireLogin, (req, res) => {
  res.render('account-password', { title: 'Change password', section: 'password' });
});

router.post('/account/password', requireLogin, (req, res) => {
  const { current_password: cur, new_password: next, confirm_password: again } = req.body;
  const error = next !== again ? 'The new passwords do not match.'
    : account.changePassword(uid(res), cur, next);
  if (error) { flash(req, 'error', error); return back(res, '/account/password'); }
  flash(req, 'success', 'Your password was changed.');
  back(res, '/profile');
});

router.get('/account/addresses', requireLogin, (req, res) => {
  const addresses = account.listAddresses(uid(res));
  const editing = req.query.edit ? account.getAddress(uid(res), req.query.edit) : null;
  res.render('account-addresses', { title: 'Address book', section: 'addresses', addresses, editing });
});

router.post('/account/addresses', requireLogin, (req, res) => {
  const result = account.saveAddress(uid(res), req.body);
  flash(req, result.error ? 'error' : 'success', result.error || 'Address added.');
  back(res, '/account/addresses');
});

router.post('/account/addresses/:id', requireLogin, (req, res) => {
  const result = account.saveAddress(uid(res), req.body, Number.parseInt(req.params.id, 10));
  flash(req, result.error || result.notFound ? 'error' : 'success',
    result.error || (result.notFound ? 'Address not found.' : 'Address updated.'));
  back(res, '/account/addresses');
});

router.post('/account/addresses/:id/default', requireLogin, (req, res) => {
  const ok = account.makeDefaultAddress(uid(res), Number.parseInt(req.params.id, 10));
  flash(req, ok ? 'success' : 'error', ok ? 'Default address changed.' : 'Address not found.');
  back(res, '/account/addresses');
});

router.post('/account/addresses/:id/delete', requireLogin, (req, res) => {
  const ok = account.deleteAddress(uid(res), Number.parseInt(req.params.id, 10));
  flash(req, ok ? 'success' : 'error', ok ? 'Address removed.' : 'Address not found.');
  back(res, '/account/addresses');
});

router.get('/account/wishlist', requireLogin, (req, res) => {
  res.render('account-wishlist', { title: 'Wishlist', section: 'wishlist', items: account.listWishlist(uid(res)), ratings: catalog.ratingSummary() });
});

router.post('/account/wishlist/add', requireLogin, (req, res) => {
  const ok = account.addToWishlist(uid(res), req.body.product_id);
  flash(req, ok ? 'success' : 'error', ok ? 'Saved to your wishlist.' : 'Product not found.');
  back(res, ok ? `/product/${Number.parseInt(req.body.product_id, 10)}` : '/');
});

router.post('/account/wishlist/remove', requireLogin, (req, res) => {
  account.removeFromWishlist(uid(res), req.body.product_id);
  flash(req, 'success', 'Removed from your wishlist.');
  back(res, req.body.from === 'product' ? `/product/${Number.parseInt(req.body.product_id, 10)}` : '/account/wishlist');
});

router.post('/account/orders/:id/cancel', requireLogin, (req, res) => {
  const result = orders.cancelOrder(uid(res), Number.parseInt(req.params.id, 10));
  const bad = result.notFound ? 'Order not found.' : result.error;
  flash(req, bad ? 'error' : 'success', bad || `Order #${req.params.id} was cancelled.`);
  back(res, '/profile#orders');
});

router.post('/account/orders/:id/reorder', requireLogin, (req, res) => {
  const result = orders.reorder(uid(res), Number.parseInt(req.params.id, 10));
  if (result.notFound) { flash(req, 'error', 'Order not found.'); return back(res, '/profile#orders'); }
  flash(req, 'success', `Added ${result.added} item(s) from order #${req.params.id} to your cart.`);
  back(res, '/cart');
});

module.exports = router;
