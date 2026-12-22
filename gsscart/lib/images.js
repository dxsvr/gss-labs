// lib/images.js - product picture URLs for the mobile API.
// Pictures are hosted on the internet (Picsum placeholder photos), not on this
// server. To use real product photos, replace a URL below with a link to a
// photo you are allowed to use. Products without an entry (for example ones
// added in the admin panel) get a stable photo based on their id.

const IMAGE_SIZE = Number(process.env.IMAGE_SIZE || 600);
const photo = (seed) => `https://picsum.photos/seed/${seed}/${IMAGE_SIZE}/${IMAGE_SIZE}`;

const URLS = {
  1: photo('gss-tshirt'),    // Classic Cotton T-Shirt
  2: photo('gss-jacket'),    // Waterproof Rain Jacket
  3: photo('gss-socks'),     // Merino Wool Socks
  4: photo('gss-earbuds'),   // Wireless Earbuds
  5: photo('gss-charger'),   // USB-C Fast Charger
  6: photo('gss-keyboard'),  // Mechanical Keyboard
  7: photo('gss-monitor'),   // 27" 4K Monitor
  8: photo('gss-coffee'),    // Pour-Over Coffee Set
  9: photo('gss-skillet'),   // Cast Iron Skillet
  10: photo('gss-board'),    // Bamboo Cutting Board
  11: photo('gss-websec'),   // Web Security Fundamentals
  12: photo('gss-cook'),     // The Pragmatic Cook
};

function imageUrl(productId) {
  const id = Number.parseInt(productId, 10);
  return URLS[id] || photo(`gss-${Number.isFinite(id) ? id : 0}`);
}

// Returns the same object with an image_url added. `idKey` is the field that
// holds the product id ("id" for products, "product_id" for cart/order lines).
function withImage(row, idKey = 'id') {
  return row ? { ...row, image_url: imageUrl(row[idKey]) } : row;
}

module.exports = { imageUrl, withImage };
