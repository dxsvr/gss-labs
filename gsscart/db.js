// db.js - SQLite database (Node's built-in node:sqlite) with auto-seeding.
//
// By default the database is re-seeded on every start, so anything planted by
// lab users (stored XSS, fake orders, extra accounts) disappears on restart.
// Docker uses DB_PATH=:memory: (RAM only). Locally it is a file under data/
// that is deleted on start unless RESET_ON_START=false.

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'gsscart.db');
const RESET_ON_START = process.env.RESET_ON_START !== 'false';

// VULNERABILITY (supporting, weak hashing): unsalted SHA-256 so the login
// query can compare the hash inside raw SQL. Patch: use scrypt/bcrypt/argon2
// with a per-user salt and verify in code (crypto.scrypt + timingSafeEqual).
function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  phone         TEXT,
  address       TEXT,
  role          TEXT NOT NULL DEFAULT 'customer',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  name        TEXT NOT NULL,
  description TEXT NOT NULL,
  price       REAL NOT NULL,
  stock       INTEGER NOT NULL DEFAULT 100,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  rating     INTEGER NOT NULL DEFAULT 5,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cart_items (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity   INTEGER NOT NULL,
  PRIMARY KEY (user_id, product_id)
);
CREATE TABLE IF NOT EXISTS promo_codes (
  code  TEXT PRIMARY KEY,
  kind  TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
  value REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS cart_promos (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  code    TEXT NOT NULL REFERENCES promo_codes(code)
);
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wishlist (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, product_id)
);
CREATE TABLE IF NOT EXISTS addresses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  label       TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  address     TEXT NOT NULL,
  city        TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  country     TEXT NOT NULL DEFAULT '',
  is_default  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  subtotal         REAL NOT NULL,
  discount         REAL NOT NULL DEFAULT 0,
  total            REAL NOT NULL,
  promo_code       TEXT,
  shipping_name    TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'Pending',
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  name       TEXT NOT NULL,
  price      REAL NOT NULL,
  quantity   INTEGER NOT NULL
);
`;

const CATEGORIES = ['Apparel', 'Electronics', 'Home & Kitchen', 'Books'];

const PRODUCTS = [
  ['Apparel', 'Classic Cotton T-Shirt', 'Soft, breathable 100% cotton tee in charcoal grey.', 19.99],
  ['Apparel', 'Waterproof Rain Jacket', 'Lightweight shell with taped seams and a packable hood.', 89.0],
  ['Apparel', 'Merino Wool Socks (3 pack)', 'Warm, odour-resistant socks for everyday wear.', 24.5],
  ['Electronics', 'Wireless Earbuds', 'Bluetooth 5.3 earbuds with a 24-hour charging case.', 59.99],
  ['Electronics', 'USB-C Fast Charger 65W', 'Compact GaN charger for laptops and phones.', 39.0],
  ['Electronics', 'Mechanical Keyboard', 'Hot-swappable switches, RGB backlight, aluminium frame.', 129.0],
  ['Electronics', '27" 4K Monitor', 'IPS panel, 99% sRGB, USB-C with 90W power delivery.', 349.99],
  ['Home & Kitchen', 'Pour-Over Coffee Set', 'Glass dripper, carafe and 100 paper filters.', 34.95],
  ['Home & Kitchen', 'Cast Iron Skillet 10"', 'Pre-seasoned skillet that goes from stove to oven.', 29.99],
  ['Home & Kitchen', 'Bamboo Cutting Board', 'Large reversible board with a juice groove.', 22.0],
  ['Books', 'Web Security Fundamentals', 'A practical introduction to securing web applications.', 42.0],
  ['Books', 'The Pragmatic Cook', 'Simple recipes for busy weeknights.', 18.75],
];

const PROMO_CODES = [
  ['SAVE10', 'percent', 10],
  ['WELCOME5', 'fixed', 5],
];

function seed(db, adminPassword, customerPassword) {
  const insertCategory = db.prepare('INSERT INTO categories (name) VALUES (?)');
  const categoryIds = {};
  for (const name of CATEGORIES) {
    categoryIds[name] = Number(insertCategory.run(name).lastInsertRowid);
  }

  const insertProduct = db.prepare(
    'INSERT INTO products (category_id, name, description, price) VALUES (?, ?, ?, ?)'
  );
  for (const [category, name, description, price] of PRODUCTS) {
    insertProduct.run(categoryIds[category], name, description, price);
  }

  const insertPromo = db.prepare('INSERT INTO promo_codes (code, kind, value) VALUES (?, ?, ?)');
  for (const promo of PROMO_CODES) insertPromo.run(...promo);

  const insertUser = db.prepare(
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, address, role)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertUser.run('admin@gsscart.local', hashPassword(adminPassword), 'Store', 'Admin',
    '555-0100', '1 Admin Way, Lab City', 'admin');
  const alice = Number(insertUser.run('alice@example.com', hashPassword(customerPassword), 'Alice',
    'Anderson', '555-0101', '12 Maple Street, Springfield', 'customer').lastInsertRowid);
  const bob = Number(insertUser.run('bob@example.com', hashPassword(customerPassword), 'Bob',
    'Brown', '555-0102', '34 Oak Avenue, Riverton', 'customer').lastInsertRowid);

  // A couple of past orders so the IDOR exercise has something to find.
  const insertOrder = db.prepare(
    `INSERT INTO orders (user_id, subtotal, discount, total, promo_code, shipping_name, shipping_address, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, product_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)'
  );
  const o1 = Number(insertOrder.run(alice, 129.0, 12.9, 116.1, 'SAVE10', 'Alice Anderson',
    '12 Maple Street, Springfield', 'Shipped').lastInsertRowid);
  insertItem.run(o1, 6, 'Mechanical Keyboard', 129.0, 1);
  const o2 = Number(insertOrder.run(bob, 79.98, 0, 79.98, null, 'Bob Brown',
    '34 Oak Avenue, Riverton', 'Pending').lastInsertRowid);
  insertItem.run(o2, 4, 'Wireless Earbuds', 59.99, 1);
  insertItem.run(o2, 1, 'Classic Cotton T-Shirt', 19.99, 1);

  const insertReview = db.prepare(
    'INSERT INTO reviews (product_id, user_id, rating, body) VALUES (?, ?, ?, ?)'
  );
  insertReview.run(4, alice, 5, 'Great sound for the price. Battery lasts all day.');
  insertReview.run(6, bob, 4, 'Lovely to type on, a little loud for the office.');

  // One saved address each, so the address book and checkout have something to show.
  const insertAddress = db.prepare(
    `INSERT INTO addresses (user_id, label, name, phone, address, city, postal_code, country, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertAddress.run(alice, 'Home', 'Alice Anderson', '555-0101', '12 Maple Street', 'Springfield', '62701', 'USA');
  insertAddress.run(bob, 'Home', 'Bob Brown', '555-0102', '34 Oak Avenue', 'Riverton', '82501', 'USA');
}

function openDatabase() {
  // DB_PATH=:memory: keeps the whole database in RAM (used in Docker): no disk
  // writes at all, and it is naturally fresh on every start.
  const inMemory = DB_PATH === ':memory:';
  if (!inMemory) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    if (RESET_ON_START) {
      for (const suffix of ['', '-wal', '-shm', '-journal']) fs.rmSync(DB_PATH + suffix, { force: true });
    }
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n === 0) {
    const adminPassword = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    const customerPassword = process.env.CUSTOMER_PASSWORD || 'Customer123!';
    seed(db, adminPassword, customerPassword);
    console.log('[gsscart] Database seeded.');
    console.log(`[gsscart]   admin@gsscart.local / ${adminPassword}`);
    console.log(`[gsscart]   alice@example.com, bob@example.com / ${customerPassword}`);
  }
  return db;
}

const db = openDatabase();

module.exports = { db, hashPassword };
