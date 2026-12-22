// lib/middleware.js - helpers shared by the routes.
// The lab gate and the security headers here are deployment protections for
// running the lab on the internet. They are NOT part of the exercises.

const crypto = require('node:crypto');
const { db } = require('../db');
const { bearerToken, userIdForToken } = require('./tokens');

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Lab gate: only people who have the lab password can reach the vulnerable
// app. Browsers log in with HTTP Basic auth. The mobile app sends the lab
// password in an X-Lab-Key header instead, because its Authorization header
// carries the user's bearer token.
function labGate(user, password) {
  return (req, res, next) => {
    if (req.path === '/healthz') return next();
    const key = req.get('x-lab-key');
    if (key && safeEqual(key, password)) return next();

    const [scheme, encoded] = (req.get('authorization') || '').split(' ');
    if (scheme === 'Basic' && encoded &&
        safeEqual(Buffer.from(encoded, 'base64').toString(), `${user}:${password}`)) {
      return next();
    }
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'Lab access required: send the X-Lab-Key header.' });
    }
    res.set('WWW-Authenticate', 'Basic realm="GSSCart lab", charset="UTF-8"');
    return res.status(401).send('Lab access requires a password.');
  };
}

// Load the logged-in user (if any): mobile app bearer token first, then the
// website session cookie.
function loadUser(req, res, next) {
  res.locals.user = null;
  const token = bearerToken(req);
  const userId = token ? userIdForToken(token) : req.session && req.session.userId;
  if (userId) {
    res.locals.user = db
      .prepare('SELECT id, email, first_name, last_name, role FROM users WHERE id = ?')
      .get(userId) || null;
    if (!res.locals.user && !token) req.session = null;
  }
  res.locals.cartCount = res.locals.user
    ? db.prepare('SELECT COALESCE(SUM(quantity), 0) AS n FROM cart_items WHERE user_id = ?')
      .get(res.locals.user.id).n
    : 0;
  res.locals.navCategories = db.prepare('SELECT id, name FROM categories ORDER BY id').all();
  // Used by the header to show the "hidden" admin link (see adminClaimed).
  res.locals.roleCookie = req.cookies.role || '';
  res.locals.flash = req.session && req.session.flash;
  if (req.session) delete req.session.flash;
  next();
}

// VULNERABILITY (Broken Access Control): "admin" is whatever the client says.
// The website trusts a plain, unsigned `role` cookie; the mobile API trusts
// an `X-User-Role` header (the app gets the role in the login response and
// sends it back). Set role=admin / X-User-Role: admin and the admin panel
// and /api/admin/* open - no login needed.
// Patch: use the role stored on the server for the logged-in user:
//        return Boolean(res.locals.user && res.locals.user.role === 'admin')
function adminClaimed(req) {
  return req.cookies.role === 'admin' || req.get('x-user-role') === 'admin';
}

function requireLogin(req, res, next) {
  if (res.locals.user) return next();
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ error: 'Login required' });
  }
  return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
}

function flash(req, type, message) {
  if (req.session) req.session.flash = { type, message };
}

// Only allow local redirects after login (avoids an open redirect, which is
// not one of the exercises).
function safeNext(next) {
  return typeof next === 'string' && /^\/(?![\/\\])/.test(next) ? next : '/';
}

// JSON for API clients: JSON bodies, Accept: application/json, or a bearer token.
function wantsJson(req) {
  return Boolean(
    req.is('application/json') ||
    (req.get('accept') || '').startsWith('application/json') ||
    bearerToken(req)
  );
}

module.exports = { labGate, loadUser, adminClaimed, requireLogin, flash, safeNext, wantsJson };
