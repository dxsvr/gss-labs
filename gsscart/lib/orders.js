// lib/orders.js - cart, promo codes, checkout, profiles and orders.
// Shared by the website and the mobile API.
const { db } = require('../db');
const { withImage } = require('./images');

const money = (n) => Math.round(Number(n) * 100) / 100;

function cartItems(userId) {
  return db
    .prepare(
      `SELECT c.product_id, c.quantity, p.name, p.price, cat.name AS category
       FROM cart_items c JOIN products p ON p.id = c.product_id
       JOIN categories cat ON cat.id = p.category_id
       WHERE c.user_id = ? ORDER BY p.name`
    )
    .all(userId)
    .map((i) => withImage(i, 'product_id'));
}

function discountFor(promo, subtotal) {
  if (!promo) return 0;
  const amount = promo.kind === 'percent' ? (subtotal * promo.value) / 100 : promo.value;
  return money(Math.min(amount, subtotal));
}

function getPromo(userId) {
  return db
    .prepare(
      'SELECT p.code, p.kind, p.value FROM cart_promos cp JOIN promo_codes p ON p.code = cp.code WHERE cp.user_id = ?'
    )
    .get(userId) || null;
}

// Cart with totals calculated from the database (what the user should pay).
function cartSummary(userId) {
  const items = cartItems(userId);
  const subtotal = money(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
  const promo = getPromo(userId);
  const discount = discountFor(promo, subtotal);
  // Same defaults the website pre-fills in the checkout form.
  const me = db.prepare('SELECT first_name, last_name, address FROM users WHERE id = ?').get(userId);
  return {
    items, subtotal, promo, discount, total: money(subtotal - discount),
    shipping_name: me ? `${me.first_name} ${me.last_name}` : '',
    shipping_address: me && me.address ? me.address : '',
  };
}

// Returns the product name, or null if the product does not exist.
function addToCart(userId, productId, quantity) {
  const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(productId);
  if (!product) return null;
  const qty = Math.min(99, Math.max(1, Number.parseInt(quantity, 10) || 1));
  db.prepare(
    `INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
     ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = MIN(99, quantity + excluded.quantity)`
  ).run(userId, product.id, qty);
  return product.name;
}

function removeFromCart(userId, productId) {
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?')
    .run(userId, Number.parseInt(productId, 10));
}

// Sets an exact quantity (0 removes the item). Returns false if the item is not in the cart
// or the quantity is not a number.
function setCartQuantity(userId, productId, quantity) {
  const qty = Number.parseInt(quantity, 10);
  if (!Number.isFinite(qty) || qty < 0) return false;
  if (qty === 0) {
    removeFromCart(userId, productId);
    return true;
  }
  const result = db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?')
    .run(Math.min(99, qty), userId, Number.parseInt(productId, 10));
  return result.changes > 0;
}

function clearPromo(userId) {
  db.prepare('DELETE FROM cart_promos WHERE user_id = ?').run(userId);
}

// Returns the promo code applied, or null if the code is not valid.
function applyPromo(userId, code) {
  const promo = db.prepare('SELECT code FROM promo_codes WHERE code = ?')
    .get(String(code || '').trim().toUpperCase());
  if (!promo) {
    db.prepare('DELETE FROM cart_promos WHERE user_id = ?').run(userId);
    return null;
  }
  db.prepare(
    'INSERT INTO cart_promos (user_id, code) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET code = excluded.code'
  ).run(userId, promo.code);
  return promo.code;
}

// Places an order from the checkout request body. Returns { error } or { orderId, total }.
function placeOrder(userId, body) {
  const shippingName = String(body.shipping_name || '').trim().slice(0, 200);
  const shippingAddress = String(body.shipping_address || '').trim().slice(0, 500);

  // VULNERABILITY (Business logic / price manipulation): prices, quantities
  // and the discount are taken from the request body (hidden fields in the
  // cart form, or the JSON a mobile app sends) instead of the database.
  // Change items[0][price] to 0.01 or discount to 9999.
  // Patch: ignore body.items/body.discount, take the items and totals from
  //        cartSummary(userId), which reads prices and the promo from the database.
  const posted = Array.isArray(body.items) ? body.items : Object.values(body.items || {});
  const items = posted
    .map((i) => ({
      product_id: Number.parseInt(i && i.product_id, 10),
      price: Number.parseFloat(i && i.price),
      quantity: Number.parseInt(i && i.quantity, 10),
    }))
    .filter((i) => i.product_id && Number.isFinite(i.price) && i.quantity > 0)
    .slice(0, 50);
  const discount = money(Number.parseFloat(body.discount) || 0);

  if (items.length === 0 || !shippingName || !shippingAddress) {
    return { error: 'Your cart is empty or the shipping details are missing.' };
  }

  const subtotal = money(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
  const total = money(subtotal - discount);
  const promo = getPromo(userId);
  const getName = db.prepare('SELECT name FROM products WHERE id = ?');

  db.exec('BEGIN');
  try {
    const orderId = Number(
      db.prepare(
        `INSERT INTO orders (user_id, subtotal, discount, total, promo_code, shipping_name, shipping_address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, subtotal, discount, total, promo ? promo.code : null,
        shippingName, shippingAddress).lastInsertRowid
    );
    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    for (const i of items) {
      const row = getName.get(i.product_id);
      insertItem.run(orderId, i.product_id, row ? row.name : `Product #${i.product_id}`,
        money(i.price), i.quantity);
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM cart_promos WHERE user_id = ?').run(userId);
    db.exec('COMMIT');
    return { orderId, total };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function getProfile(id) {
  return db
    .prepare(
      'SELECT id, email, first_name, last_name, phone, address, role, created_at FROM users WHERE id = ?'
    )
    .get(id);
}

function listOrders(userId) {
  return db
    .prepare('SELECT id, total, status, created_at FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(userId);
}

// NOTE: looks up any order by id - the ownership check is missing on purpose
// (IDOR, see routes/account.js and routes/api.js).
function getOrder(id) {
  const order = db
    .prepare(
      `SELECT o.*, u.email, u.first_name, u.last_name
       FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
    )
    .get(id);
  if (!order) return null;
  order.items = db
    .prepare(
      `SELECT oi.product_id, oi.name, oi.price, oi.quantity, cat.name AS category
       FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN categories cat ON cat.id = p.category_id WHERE oi.order_id = ?`
    )
    .all(id)
    .map((i) => withImage(i, 'product_id'));
  return order;
}

// ---- Order actions (these check the order belongs to the user) ---------------------

function ownOrder(userId, orderId) {
  return db.prepare('SELECT id, status FROM orders WHERE id = ? AND user_id = ?')
    .get(Number.parseInt(orderId, 10), userId);
}

// Returns { notFound: true }, { error } or { ok: true }.
function cancelOrder(userId, orderId) {
  const order = ownOrder(userId, orderId);
  if (!order) return { notFound: true };
  if (order.status !== 'Pending') return { error: 'Only pending orders can be cancelled.' };
  db.prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?").run(order.id);
  return { ok: true };
}

// Puts the items of a past order back in the cart (current prices).
// Returns { notFound: true } or { added, skipped }.
function reorder(userId, orderId) {
  const order = ownOrder(userId, orderId);
  if (!order) return { notFound: true };
  let added = 0;
  let skipped = 0;
  for (const item of db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(order.id)) {
    if (addToCart(userId, item.product_id, item.quantity)) added += 1;
    else skipped += 1;
  }
  return { added, skipped };
}

function listPromos() {
  return db.prepare('SELECT code, kind, value FROM promo_codes ORDER BY code').all()
    .map((p) => ({ ...p, text: p.kind === 'percent' ? `${p.value}% off` : `$${p.value} off` }));
}

function listUsers() {
  return db
    .prepare('SELECT id, email, first_name, last_name, role, created_at FROM users ORDER BY id')
    .all();
}

module.exports = {
  cartSummary, addToCart, removeFromCart, setCartQuantity, clearPromo, applyPromo, placeOrder,
  cancelOrder, reorder, listPromos,
  getProfile, listOrders, getOrder, listUsers,
};
