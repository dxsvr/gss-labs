// server.js - GSSCart entry point.
//
// GSSCart is INTENTIONALLY VULNERABLE (see README.md). Never put real data in
// it. The deployment protections below (lab password, loopback-only default,
// TLS, security headers) are there so the lab can run on a server without
// letting strangers use it. They are not part of the exercises.
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');

const express = require('express');
const cookieParser = require('cookie-parser');
const cookieSession = require('cookie-session');

require('./db'); // opens and seeds the database
const { labGate, loadUser } = require('./lib/middleware');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000); // plain HTTP when no TLS files
const HTTP_PORT = Number(process.env.HTTP_PORT || 8080); // redirect to HTTPS
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 8443);
const TLS_CERT = process.env.TLS_CERT || '';
const TLS_KEY = process.env.TLS_KEY || '';
const PUBLIC_HOST = process.env.PUBLIC_HOST || ''; // e.g. shop.example.com, for redirects
const LAB_USER =process.env.LAB_USER || 'lab';
const LAB_PASSWORD = process.env.LAB_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const useTls = Boolean(TLS_CERT && TLS_KEY);
const isLoopback = ['127.0.0.1', '::1', 'localhost'].includes(HOST);

// Refuse to expose the vulnerable app beyond this machine without the gate.
if (!isLoopback && !LAB_PASSWORD) {
  console.error('[gsscart] Refusing to listen on ' + HOST + ' without LAB_PASSWORD.');
  console.error('[gsscart] Set LAB_PASSWORD (and optionally LAB_USER) to protect the lab.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Defaults so the header renders even on early errors (before loadUser runs).
Object.assign(app.locals, {
  user: null, roleCookie: '', flash: null, cartCount: 0, navCategories: [],
  ...require('./lib/art'), // productArt(), stars() for the templates
});

// Deployment hardening headers. No Content-Security-Policy on purpose: a CSP
// would block the XSS exercises.
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.get('/healthz', (req, res) => res.type('text').send('ok'));
if (LAB_PASSWORD) app.use(labGate(LAB_USER, LAB_PASSWORD));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());
app.use(
  cookieSession({
    name: 'gsscart.sid',
    keys: [SESSION_SECRET],
    httpOnly: true,
    sameSite: 'lax',
    secure: useTls,
    maxAge: 8 * 60 * 60 * 1000,
  })
);
app.use(loadUser);

app.use(require('./routes/shop'));
app.use(require('./routes/auth'));
app.use(require('./routes/account'));
app.use(require('./routes/cart'));
app.use(require('./routes/admin'));
app.use(require('./routes/api')); // mobile app JSON API

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.status(404).render('error', { title: 'Not found', status: 404, message: 'Page not found.' });
});

// Generic error page: no stack traces to the browser or the app.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[gsscart]', err);
  const message = status >= 500 ? 'Something went wrong.' : err.expose ? err.message : 'Bad request.';
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message });
  res.status(status).render('error', { title: 'Error', status, message });
});

if (useTls) {
  const tls = { cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY) };
  https.createServer(tls, app).listen(HTTPS_PORT, HOST, () => {
    console.log(`[gsscart] HTTPS on ${HOST}:${HTTPS_PORT}`);
  });
  http
    .createServer((req, res) => {
      const host = PUBLIC_HOST || String(req.headers.host || '').replace(/:\d+$/, '');
      res.writeHead(301, { Location: `https://${host}${req.url}` });
      res.end();
    })
    .listen(HTTP_PORT, HOST, () => {
      console.log(`[gsscart] HTTP->HTTPS redirect on ${HOST}:${HTTP_PORT}`);
    });
} else {
  app.listen(PORT, HOST, () => {
    console.log(`[gsscart] Listening on http://${HOST}:${PORT}`);
  });
}

if (LAB_PASSWORD) console.log(`[gsscart] Lab gate on (user "${LAB_USER}").`);
else console.log('[gsscart] Lab gate off (loopback only).');
