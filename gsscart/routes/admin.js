// routes/admin.js - admin panel: list users, add products.
const express = require('express');
const { db } = require('../db');
const { flash } = require('../lib/middleware');

const router = express.Router();

// VULNERABILITY (Broken Access Control): "admin" is decided by a plain,
// unsigned cookie named `role` that the browser can edit. Set role=admin in
// dev tools (or send  Cookie: role=admin ) and /admin opens - no login needed.
// Patch: check the role stored on the server for the session user:
//        if (!res.locals.user || res.locals.user.role !== 'admin') return res.status(403)...
function adminOnly(req, res, next) {
  if (req.cookies.role === 'admin') return next();
  return res.status(403).render('error', {
    title: 'Forbidden', status: 403, message: 'Admins only.',
  });
}

router.use('/admin', adminOnly);

router.get('/admin', (req, res) => {
  const users = db
    .prepare('SELECT id, email, first_name, last_name, role, created_at FROM users ORDER BY id')
    .all();
  const products = db
    .prepare(
      'SELECT p.id, p.name, p.price, c.name AS category FROM products p JOIN categories c ON c.id = p.category_id ORDER BY p.id DESC'
    )
    .all();
  const categories = db.prepare('SELECT id, name FROM categories ORDER BY name').all();
  res.render('admin', { title: 'Admin', users, products, categories });
});

router.post('/admin/products', (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 200);
  const description = String(req.body.description || '').trim().slice(0, 2000);
  const price = Number.parseFloat(req.body.price);
  const categoryId = Number.parseInt(req.body.category_id, 10);
  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);

  if (!name || !description || !Number.isFinite(price) || price < 0 || !category) {
    flash(req, 'error', 'Name, description, a valid price and a category are required.');
    return res.redirect('/admin');
  }
  db.prepare('INSERT INTO products (category_id, name, description, price) VALUES (?, ?, ?, ?)')
    .run(categoryId, name, description, Math.round(price * 100) / 100);
  flash(req, 'success', `Product "${name}" added.`);
  res.redirect('/admin');
});

module.exports = router;
