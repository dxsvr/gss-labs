// lib/tokens.js - bearer tokens for the mobile app.
// The app sends  Authorization: Bearer <token>  on every request. Only a
// SHA-256 hash of each token is stored. Tokens live in the database, so they
// end when the server restarts (the database is re-seeded) or after TOKEN_TTL_HOURS.
const crypto = require('node:crypto');
const { db } = require('../db');

const TTL_HOURS = Number(process.env.TOKEN_TTL_HOURS || 12);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function issueToken(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + TTL_HOURS * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, expiresAt);
  return { token, expiresAt };
}

// Returns the user id for a valid token, or null.
function userIdForToken(token) {
  if (!token) return null;
  const row = db.prepare('SELECT user_id, expires_at FROM api_tokens WHERE token_hash = ?')
    .get(sha256(token));
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) {
    revokeToken(token);
    return null;
  }
  return row.user_id;
}

function revokeToken(token) {
  if (token) db.prepare('DELETE FROM api_tokens WHERE token_hash = ?').run(sha256(token));
}

function bearerToken(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  return match ? match[1] : null;
}

module.exports = { issueToken, userIdForToken, revokeToken, bearerToken };
