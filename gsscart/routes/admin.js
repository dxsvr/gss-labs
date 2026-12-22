// routes/admin.js - website admin panel: list users, add products.
const express = require('express');
const catalog = require('../lib/catalog');
const orders = require('../lib/orders');
const { flash, adminClaimed } = require('../lib/middleware');

const router = express.Router();

// Broken access control: adminClaimed() trusts the client (see lib/middleware.js).
router.use('/admin', (req, res, next) => {
  if (adminClaimed(req)) return next();
  return res.status(403).render('error', { title: 'Forbidden', status: 403, message: 'Admins only.' });
});

router.get('/admin', (req, res) => {
  const { products } = catalog.searchProducts('', null);
  res.render('admin', {
    title: 'Admin',
    users: orders.listUsers(),
    products: products.reverse(),
    categories: catalog.listCategories(),
  });
});

router.post('/admin/products', (req, res) => {
  const result = catalog.addProduct(req.body);
  flash(req, result.error ? 'error' : 'success', result.error || `Product "${result.name}" added.`);
  res.redirect('/admin');
});

module.exports = router;
