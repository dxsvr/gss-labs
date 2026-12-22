// lib/account.js - profile edits, password change, address book and wishlist
// for the mobile API. Unlike the six lab exercises, these are written
// properly: every record is looked up with the logged-in user's id, so one
// user can never read or change another user's data through them.
const crypto = require('node:crypto');
const { db, hashPassword } = require('../db');
const { withImage } = require('./images');
const { ratingSummary, withRating } = require('./catalog');

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

// ---- Profile -------------------------------------------------------------------

// Returns { error } or { ok: true }.
function updateProfile(userId, body) {
  const first = clean(body.first_name, 100);
  const last = clean(body.last_name, 100);
  if (!first || !last) return { error: 'First and last name are required.' };
  db.prepare('UPDATE users SET first_name = ?, last_name = ?, phone = ?, address = ? WHERE id = ?')
    .run(first, last, clean(body.phone, 50), clean(body.address, 300), userId);
  return { ok: true };
}

// Returns an error message, or null when the password was changed.
function changePassword(userId, currentPassword, newPassword) {
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  const given = Buffer.from(hashPassword(String(currentPassword || '')));
  const stored = Buffer.from(row ? row.password_hash : '');
  if (!row || given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    return 'Current password is incorrect.';
  }
  if (String(newPassword || '').length < 8) return 'New password must be at least 8 characters.';
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(String(newPassword)), userId);
  return null;
}

// ---- Address book --------------------------------------------------------------

const ADDRESS_COLUMNS = 'id, label, name, phone, address, city, postal_code, country, is_default';

function listAddresses(userId) {
  return db
    .prepare(`SELECT ${ADDRESS_COLUMNS} FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id`)
    .all(userId)
    .map((a) => ({ ...a, is_default: Boolean(a.is_default) }));
}

function getAddress(userId, id) {
  const a = db.prepare(`SELECT ${ADDRESS_COLUMNS} FROM addresses WHERE id = ? AND user_id = ?`)
    .get(Number.parseInt(id, 10), userId);
  return a ? { ...a, is_default: Boolean(a.is_default) } : null;
}

// One line, as used for the order's shipping address.
function formatAddress(a) {
  return [a.address, [a.city, a.postal_code].filter(Boolean).join(' '), a.country]
    .filter(Boolean).join(', ');
}

function setDefault(userId, id) {
  db.prepare('UPDATE addresses SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE user_id = ?')
    .run(id, userId);
}

// Create (id omitted) or update an address. Returns { error } or { address }.
function saveAddress(userId, body, id = null) {
  const values = {
    label: clean(body.label, 50),
    name: clean(body.name, 200),
    phone: clean(body.phone, 50),
    address: clean(body.address, 300),
    city: clean(body.city, 100),
    postal_code: clean(body.postal_code, 20),
    country: clean(body.country, 100),
  };
  if (!values.name || !values.address) return { error: 'Name and address are required.' };

  let addressId = id;
  if (id) {
    if (!getAddress(userId, id)) return { notFound: true };
    db.prepare(
      `UPDATE addresses SET label = ?, name = ?, phone = ?, address = ?, city = ?, postal_code = ?, country = ?
       WHERE id = ? AND user_id = ?`
    ).run(values.label, values.name, values.phone, values.address, values.city,
      values.postal_code, values.country, id, userId);
  } else {
    const first = db.prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(userId).n === 0;
    addressId = Number(
      db.prepare(
        `INSERT INTO addresses (user_id, label, name, phone, address, city, postal_code, country, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, values.label, values.name, values.phone, values.address, values.city,
        values.postal_code, values.country, first ? 1 : 0).lastInsertRowid
    );
  }
  if (body.is_default === true || body.is_default === 'true') setDefault(userId, addressId);
  return { address: getAddress(userId, addressId) };
}

// Returns false if the address does not exist (or is not the user's).
function deleteAddress(userId, id) {
  const existing = getAddress(userId, id);
  if (!existing) return false;
  db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(existing.id, userId);
  if (existing.is_default) {
    const next = db.prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId);
    if (next) setDefault(userId, next.id);
  }
  return true;
}

function makeDefaultAddress(userId, id) {
  const existing = getAddress(userId, id);
  if (!existing) return false;
  setDefault(userId, existing.id);
  return true;
}

// ---- Wishlist ------------------------------------------------------------------

function listWishlist(userId) {
  const ratings = ratingSummary();
  return db
    .prepare(
      `SELECT p.id, p.name, p.description, p.price, p.stock, p.category_id, c.name AS category
       FROM wishlist w JOIN products p ON p.id = w.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE w.user_id = ? ORDER BY w.created_at DESC, p.id DESC`
    )
    .all(userId)
    .map((r) => withRating(withImage(r), ratings));
}

function inWishlist(userId, productId) {
  return Boolean(db.prepare('SELECT 1 FROM wishlist WHERE user_id = ? AND product_id = ?')
    .get(userId, productId));
}

// Returns false if the product does not exist.
function addToWishlist(userId, productId) {
  const id = Number.parseInt(productId, 10);
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) return false;
  db.prepare('INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (?, ?)').run(userId, id);
  return true;
}

function removeFromWishlist(userId, productId) {
  db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?')
    .run(userId, Number.parseInt(productId, 10));
}

module.exports = {
  updateProfile, changePassword,
  listAddresses, getAddress, formatAddress, saveAddress, deleteAddress, makeDefaultAddress,
  listWishlist, inWishlist, addToWishlist, removeFromWishlist,
};
