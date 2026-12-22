// lib/middleware.js - helpers shared by the routes.
// The lab gate and the security headers here are deployment protections for
// running the lab on the internet. They are NOT part of the exercises.

const crypto = require('node:crypto');
const { db } = require('../db');

// Lab gate: HTTP Basic auth in front of the whole site, so only people who
// have the lab password can reach the vulnerable app.
function labGate(user, password) {
  const expected = Buffer.from(`${user}:${password}`);
  return (req, res, next) => {
    if (req.path === '/healthz') return next();
    const header = req.headers.authorization || '';
    const [scheme, encoded] = header.split(' ');
    if (scheme === 'Basic' && encoded) {
      const given = Buffer.from(encoded, 'base64');
      if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) {
        return next();
      }
    }
    res.set('WWW-Authenticate', 'Basic realm="GSSCart lab", charset="UTF-8"');
    return res.status(401).send('Lab access requires a password.');
  };
}

// Load the logged-in user (if any) for every request.
function loadUser(req, res, next) {
  res.locals.user = null;
  if (req.session && req.session.userId) {
    res.locals.user = db
      .prepare('SELECT id, email, first_name, last_name, role FROM users WHERE id = ?')
      .get(req.session.userId) || null;
    if (!res.locals.user) req.session = null;
  }
  // Used by the header to show the "hidden" admin link (see routes/admin.js).
  res.locals.roleCookie = req.cookies.role || '';
  res.locals.flash = req.session && req.session.flash;
  if (req.session) delete req.session.flash;
  next();
}

function requireLogin(req, res, next) {
  if (res.locals.user) return next();
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ error: 'Login required' });
  }
  return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
}

function flash(req, type, message) {
  req.session.flash = { type, message };
}

// Only allow local redirects after login (avoids an open redirect, which is
// not one of the exercises).
function safeNext(next) {
  return typeof next === 'string' && /^\/(?![\/\\])/.test(next) ? next : '/';
}

function wantsJson(req) {
  return req.is('application/json') || (req.get('accept') || '').startsWith('application/json');
}

module.exports = { labGate, loadUser, requireLogin, flash, safeNext, wantsJson };
