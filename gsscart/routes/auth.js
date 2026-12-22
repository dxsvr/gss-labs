// routes/auth.js - customer login and registration.
// Pages:  GET /login, GET /register
// API:    POST /api/login, POST /api/register, POST /api/logout
// The API routes accept HTML form posts (cookie session + redirect) or JSON
// (mobile app: the response includes a bearer token).
const express = require('express');
const { db, hashPassword } = require('../db');
const { issueToken, revokeToken, bearerToken } = require('../lib/tokens');
const { flash, safeNext, wantsJson } = require('../lib/middleware');

const router = express.Router();

// The website's JSON forms (public/forms.js) send X-Client: web. They use the cookie
// session, so no API token is issued for them.
const isWebClient = (req) => req.get('x-client') === 'web';

// Sign the user in: website session + role cookie, and a token for API clients.
function signIn(req, res, user) {
  req.session.userId = user.id;
  // role cookie read by adminClaimed() (lib/middleware.js). Deliberately not
  // httpOnly and not signed.
  res.cookie('role', user.role, { sameSite: 'lax', secure: req.secure, path: '/' });
  if (isWebClient(req)) return { ok: true }; // the website's own JSON form: cookie only, no token
  if (!wantsJson(req)) return null;
  const { token, expiresAt } = issueToken(user.id);
  return {
    token,
    token_type: 'Bearer',
    expires_at: expiresAt,
    user: { id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, role: user.role },
  };
}

router.get('/login', (req, res) => {
  if (res.locals.user) return res.redirect('/profile');
  res.render('login', { title: 'Customer login', next: safeNext(req.query.next), email: '' });
});

router.get('/register', (req, res) => {
  if (res.locals.user) return res.redirect('/profile');
  res.render('register', { title: 'Create an account', values: {} });
});

router.post('/api/login', (req, res) => {
  const email = String(req.body.email || '');
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);

  // VULNERABILITY (SQL Injection - login bypass): the email is concatenated
  // into the query. Try email:  ' OR 1=1 --   (any password) -> logs in as the
  // first user, the admin. Works from the website and the mobile app.
  // Patch: db.prepare('SELECT ... FROM users WHERE email = ?').get(email),
  //        then verify the password hash in code with a timing-safe compare.
  const sql =
    "SELECT id, email, first_name, last_name, role FROM users WHERE email = '" + email +
    "' AND password_hash = '" + hashPassword(password) + "'";

  let user;
  try {
    user = db.prepare(sql).get();
  } catch (err) {
    user = null;
  }

  if (!user) {
    if (wantsJson(req)) return res.status(401).json({ error: 'Invalid email or password' });
    flash(req, 'error', 'Invalid email or password.');
    return res.redirect('/login' + (next !== '/' ? '?next=' + encodeURIComponent(next) : ''));
  }

  const apiResponse = signIn(req, res, user);
  const target = next === '/' ? '/profile' : next;
  if (apiResponse && isWebClient(req)) return res.json({ ok: true, redirect: target });
  if (apiResponse) return res.json(apiResponse);
  res.redirect(target);
});

router.post('/api/register', (req, res) => {
  const values = {
    first_name: String(req.body.first_name || '').trim(),
    last_name: String(req.body.last_name || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
    phone: String(req.body.phone || '').trim(),
    address: String(req.body.address || '').trim(),
  };
  const password = String(req.body.password || '');

  let error = null;
  if (!values.first_name || !values.last_name) error = 'First and last name are required.';
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) error = 'A valid email is required.';
  else if (password.length < 8) error = 'Password must be at least 8 characters.';
  else if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(values.email)) {
    error = 'An account with that email already exists.';
  }

  if (error) {
    if (wantsJson(req)) return res.status(400).json({ error });
    return res.status(400).render('register', { title: 'Create an account', values, error });
  }

  const result = db
    .prepare(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone, address, role)
       VALUES (?, ?, ?, ?, ?, ?, 'customer')`
    )
    .run(values.email, hashPassword(password), values.first_name, values.last_name,
      values.phone, values.address);

  const user = { id: Number(result.lastInsertRowid), ...values, role: 'customer' };
  const apiResponse = signIn(req, res, user);
  if (apiResponse && !isWebClient(req)) return res.status(201).json(apiResponse);
  flash(req, 'success', 'Welcome to GSSCart!');
  if (apiResponse) return res.status(201).json({ ok: true, redirect: '/profile' });
  res.redirect('/profile');
});

router.post('/api/logout', (req, res) => {
  revokeToken(bearerToken(req));
  req.session = null;
  res.clearCookie('role', { path: '/' });
  if (wantsJson(req)) return res.json({ ok: true });
  res.redirect('/');
});

module.exports = router;
