// lib/images.js - product picture URLs for the mobile API.
// The pictures are hosted on other websites, not on this server, so the app
// downloads them directly. If one of those sites removes or moves an image, the
// app will show a broken picture: replace the URL below. Use https:// links
// (Android blocks plain http by default). Products without an entry (for
// example ones added in the admin panel) get a placeholder photo from Picsum
// based on their id.

const IMAGE_SIZE = Number(process.env.IMAGE_SIZE || 600);
const photo = (seed) => `https://picsum.photos/seed/${seed}/${IMAGE_SIZE}/${IMAGE_SIZE}`;

const URLS = {
  1: 'https://nobero.com/cdn/shop/files/black_e71c8f0e-be72-4395-8509-264871d9af3d.jpg?v=1751970778', // Classic Cotton T-Shirt
  2: 'https://contents.mediadecathlon.com/p2804415/71cf282ae08b52a1af97756cd1176158/p2804415.jpg', // Waterproof Rain Jacket
  3: 'https://amajiclothing.com/cdn/shop/files/merino-wool-cushioned-crew-socks-3pack-04_ed_flatlay_hinoki-sunlit-tatami-macro-nano3-2026-12-14.jpg?v=1797275158&width=900', // Merino Wool Socks (3 pack)
  4: 'https://izoleapv4-prod-assets.izoleap.com/izoleap_m_31/pims/cp_img/810145323632_2-image1_v1786110140859.webp', // Wireless Earbuds
  5: 'https://www.portronics.com/cdn/shop/files/portronics_adapto_65b_65w_fast_charging_adaptor.png?v=1782462177', // USB-C Fast Charger 65W
  6: 'https://urx.co.in/cdn/shop/files/black-1_02a5590f-56df-435a-b4f0-f793f5785e88.png?v=1790938152', // Mechanical Keyboard
  7: 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/peripherals/monitors/s-series/s2722qc/media-gallery/s2722qc_cfp_00025rf095_gy.psd?fmt=png-alpha&pscan=auto&scl=1&hei=320&wid=330&qlt=100,1&resMode=sharp2&size=330,320&chrss=full', // 27" 4K Monitor
  8: 'https://thebeanco.in/wp-content/uploads/2024/05/12.jpg', // Pour-Over Coffee Set
  9: 'https://www.lifelongindiaonline.com/cdn/shop/files/LLCIFP010_41000x1000_587d0408-e4c7-49a7-8710-e05fb6b0c88b.jpg?v=1752565133&width=940', // Cast Iron Skillet 10"
  10: 'https://bambooproducts.in/wp-content/uploads/2021/09/Bamboo-cutting-board-3.jpg', // Bamboo Cutting Board
  11: 'https://evincepub.com/wp-content/uploads/2023/03/9789356731110-Fundamentals-Of-Cyber-Security-Front-Cover-Copy.jpg', // Web Security Fundamentals
  12: 'https://img.magnific.com/free-psd/cooking-delicious-food-template_23-2151957888.jpg?semt=ais_hybrid&w=740&q=80', // The Pragmatic Cook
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
