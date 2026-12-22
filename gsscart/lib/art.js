// lib/art.js - product pictures drawn as inline SVG, so the shop needs no image
// files. The icon depends on the category and the colour on the product id.
// Only trusted values (category name, numeric id) go into the SVG.
const { imageUrl } = require('./images');

const ICONS = {
  Apparel:
    '<path d="M34 22 46 15q4 7 8 0l12 7 12 14-10 7v40H32V43l-10-7z"/>',
  Electronics:
    '<path d="M26 62V52a24 24 0 0 1 48 0v10" fill="none" stroke-width="7" stroke-linecap="round"/>' +
    '<rect x="20" y="56" width="16" height="26" rx="6"/><rect x="64" y="56" width="16" height="26" rx="6"/>',
  'Home & Kitchen':
    '<path d="M24 34h44v36a14 14 0 0 1-14 14H38a14 14 0 0 1-14-14z"/>' +
    '<path d="M68 44h6a10 10 0 0 1 0 20h-6" fill="none" stroke-width="7"/>' +
    '<path d="M36 16q4 6 0 12M48 16q4 6 0 12M60 16q4 6 0 12" fill="none" stroke-width="4" stroke-linecap="round"/>',
  Books:
    '<path d="M22 22h24q4 0 4 4v58q0-4-4-4H22z"/><path d="M78 22H54q-4 0-4 4v58q0-4 4-4h24z" opacity=".75"/>',
};
// More specific icons, picked by a keyword in the product name.
const KEYS = Array.from({ length: 18 }, (_, i) =>
  `<rect x="${20 + (i % 6) * 10}" y="${41 + Math.floor(i / 6) * 9}" width="7" height="6" rx="1" fill="#fff" stroke="none" opacity=".8"/>`
).join('');
const NAME_ICONS = [
  ['monitor', '<rect x="14" y="20" width="72" height="46" rx="4"/><rect x="44" y="66" width="12" height="10"/><rect x="30" y="76" width="40" height="6" rx="3"/>'],
  ['keyboard', '<rect x="14" y="34" width="72" height="36" rx="5"/>' + KEYS],
  ['charger', '<rect x="30" y="36" width="40" height="38" rx="8"/><rect x="38" y="20" width="6" height="18" rx="2"/><rect x="56" y="20" width="6" height="18" rx="2"/><path d="M50 74v14" fill="none" stroke-width="6" stroke-linecap="round"/>'],
  ['socks', '<path d="M38 14h22v42l12 10a11 11 0 0 1-8 20H50L32 72a8 8 0 0 1-2-6V22a8 8 0 0 1 8-8z"/>'],
  ['jacket', '<path d="M34 16l12-3q4 6 8 0l12 3 14 14-2 52H68V44v42H32V44v38H22l-2-52z"/><path d="M50 22v62" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>'],
  ['skillet', '<circle cx="42" cy="54" r="26"/><rect x="64" y="49" width="28" height="10" rx="5"/>'],
  ['board', '<rect x="16" y="22" width="58" height="60" rx="10"/><circle cx="82" cy="52" r="6" fill="none" stroke-width="4"/><rect x="24" y="30" width="42" height="44" rx="6" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/>'],
];

const DEFAULT_ICON =
  '<path d="M26 36h48l-4 48H30z"/><path d="M38 36v-6a12 12 0 0 1 24 0v6" fill="none" stroke-width="6"/>';

const HUES = [195, 15, 150, 265, 35, 330, 210, 95];

function productArt(product, size = 'card') {
  const hue = HUES[(Number(product.id) || 0) % HUES.length];
  const name = String(product.name || '').toLowerCase();
  const byName = NAME_ICONS.find(([key]) => name.includes(key));
  const icon = byName ? byName[1] : ICONS[product.category] || DEFAULT_ICON;
  const fg = `hsl(${hue} 55% 42%)`;
  return (
    `<svg class="art art-${size}" viewBox="0 0 100 100" role="img" aria-hidden="true">` +
    `<rect width="100" height="100" fill="hsl(${hue} 70% 95%)"/>` +
    `<circle cx="50" cy="52" r="34" fill="hsl(${hue} 70% 89%)"/>` +
    `<g fill="${fg}" stroke="${fg}" stroke-width="0" stroke-linejoin="round">${icon}</g></svg>`
  );
}

function stars(avg) {
  const full = Math.round(Number(avg) || 0);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

const escapeHtml = (v) =>
  String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The product photo for the website. The drawn icon sits underneath and the photo
// covers it; if the photo cannot be loaded (site down, hotlink blocked) the photo
// removes itself and the icon shows instead, so there is never a broken picture.
function productImg(product, size = 'card') {
  const url = product.image_url || imageUrl(product.id);
  return (
    `<span class="img-wrap img-wrap-${size}">${productArt(product, size)}` +
    `<img src="${escapeHtml(url)}" alt="${escapeHtml(product.name)}" loading="lazy" ` +
    `referrerpolicy="no-referrer" onerror="this.remove()"></span>`
  );
}

module.exports = { productArt, productImg, stars };
