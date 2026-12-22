# GSSCart: intentionally vulnerable e-commerce lab

GSSCart is a small online shop (Node.js, Express, SQLite, EJS) with **deliberate security flaws** for training. Its layout follows the AbanteCart lab in `../abantecart`: a catalog with categories, search, product reviews, a cart with promo codes, a mock checkout, customer accounts and an admin panel.

> **Warning:** the flaws are real and exploitable. Use dummy data only. Never reuse these patterns in real code.

## Project structure

```
gsscart/
├── server.js          # Express app: lab gate, sessions, TLS, error pages
├── db.js              # SQLite schema + auto-seeding (reset on every start)
├── lib/
│   ├── middleware.js  # lab gate, current user (session or bearer token), admin check
│   ├── tokens.js      # bearer tokens for the mobile app
│   ├── images.js      # product picture URLs for the mobile API
│   ├── catalog.js     # products, categories, reviews (search SQLi lives here)
│   └── orders.js      # cart, promo, checkout (price manipulation), profiles, orders
├── routes/
│   ├── shop.js        # /  (search, category filter), /product/:id, reviews
│   ├── auth.js        # /login, /register, /api/login, /api/register, /api/logout
│   ├── account.js     # /profile, /orders/:id
│   ├── cart.js        # /cart, /api/cart/add|remove|promo, /api/checkout
│   ├── admin.js       # /admin, /admin/products
│   └── api.js         # mobile app JSON API (catalog, reviews, cart, profile, orders, admin)
├── views/             # EJS templates (+ partials/header, partials/footer)
├── public/style.css
├── Dockerfile, install.sh, update.sh, start.sh, renew-cert.sh, uninstall.sh
└── package.json, package-lock.json
```

The website and the mobile API call the same functions in `lib/`. Each flaw therefore exists in one place and behaves the same for both clients.

## Routes

| Page | API (form post or JSON) |
|---|---|
| `GET /login`: customer login | `POST /api/login` `{email, password}` |
| `GET /register` | `POST /api/register` `{first_name, last_name, email, password, phone?, address?}` |
| | `POST /api/logout` |
| `GET /cart` | `POST /api/cart/add` `{product_id, quantity}`, `POST /api/cart/remove`, `POST /api/cart/promo` `{code}` |
| | `POST /api/checkout` |
| `GET /profile`, `GET /orders/:id`, `GET /admin` | `POST /admin/products` |

Account area (all need a login, all secured to the signed-in user): `/account/edit`, `/account/password`, `/account/addresses`, `/account/wishlist`, plus *Order again* and *Cancel order* on `/profile` and order pages. The layout works on phones (the account menu becomes a swipeable row, order lists become cards).

API routes send JSON when the request uses `Content-Type: application/json`. HTML form posts get a redirect instead.

## Mobile app API

The full reference, with every request and response, is in [MOBILE_API.md](MOBILE_API.md).

The mobile app talks JSON to the same server. It gets the same content as the website: catalog, search, reviews, cart, promo codes, checkout, profile, orders and admin. It also has what a full shop app needs: a home feed, search suggestions, sorting and paging, wishlist, address book, password change, and order cancel and reorder.

**Every request** must carry the lab password in an `X-Lab-Key` header. It plays the role of the browser's Basic-auth prompt. A separate header is needed because `Authorization` carries the user's token.

**Logging in:** `POST /api/login` with a JSON body returns a bearer token. Send it on later requests as `Authorization: Bearer <token>`:

```sh
H='X-Lab-Key: <lab password from lab-credentials.txt>'
curl -s -H "$H" -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"Customer123!"}' https://<host>/api/login
# {"token":"…","token_type":"Bearer","expires_at":"…","user":{"id":2,"email":"alice@example.com","role":"customer",…}}

curl -s -H "$H" -H "Authorization: Bearer <token>" https://<host>/api/cart
```

| Method and path | Auth | Body / query | Returns |
|---|---|---|---|
| `GET /api` | | | list of endpoints |
| `POST /api/register` | | `{first_name, last_name, email, password, phone?, address?}` | token + user (201) |
| `POST /api/login` | | `{email, password}` | token + user |
| `POST /api/logout` | token | | revokes the token |
| `GET /api/me` | token | | current user |
| `GET /api/categories` | | | categories |
| `GET /api/products` | | `?q=&category=` | products |
| `GET /api/products/:id` | | | product + reviews |
| `POST /api/products/:id/reviews` | token | `{rating, body}` | reviews (201) |
| `GET /api/cart` | token | | `{items, subtotal, promo, discount, total}` |
| `POST /api/cart/add` | token | `{product_id, quantity}` | cart |
| `POST /api/cart/remove` | token | `{product_id}` | cart |
| `POST /api/cart/promo` | token | `{code}` | cart (400 if invalid) |
| `POST /api/checkout` | token | `{items:[{product_id, price, quantity}], discount, shipping_name, shipping_address}` | `{order_id, total}` (201) |
| `GET /api/profile` | token | `?id=` | profile + order list |
| `GET /api/orders` | token | | your orders |
| `GET /api/orders/:id` | token | | order with items |
| `GET /api/admin/users` | admin* | | users |
| `GET /api/admin/products` | admin* | | products |
| `POST /api/admin/products` | admin* | `{name, description, price, category_id}` | product (201) |

\*"admin" is decided by the `X-User-Role` header. That is the broken access control exercise: see the table below. The login response includes `user.role` so the app can send it back.

**Product pictures:** every product in the API (list, detail, cart items, order items) has an `image_url`. The pictures are Picsum placeholder photos hosted on the internet, not on this server, so the app loads them directly (for example with Coil or Glide). The URLs are set in `lib/images.js`. Replace an entry with a link to a real photo to change a product's picture. Products added in the admin panel get a stable photo from their id.

Errors are JSON, `{"error": "…"}`, with a matching status: 400, 401 (missing lab key or token), 403, or 404.

Notes for the app:
- **Tokens last 12 hours** (`TOKEN_TTL_HOURS`). They also end whenever the server restarts or is updated, because the database is re-seeded. Handle a 401 by sending the user back to the login screen.
- **The server uses a real Let's Encrypt certificate**, so iOS and Android trust it without extra configuration.
- **No CORS headers are sent.** Native apps (Swift, Kotlin, Flutter, React Native) don't need them. A web-based app running in a browser would.
- **Review bodies are raw user input.** Rendering them in a WebView or as HTML reproduces the stored XSS exercise in the app.

## Seeded accounts

| Account | Password |
|---|---|
| `admin@gsscart.local` (admin) | `ADMIN_PASSWORD`, or generated and printed in the log at start-up |
| `alice@example.com`, `bob@example.com` | `Customer123!` (or `CUSTOMER_PASSWORD`) |

Promo codes: `SAVE10` (10% off) and `WELCOME5` ($5 off).

The database is **deleted and re-seeded on every start**, which removes planted XSS, fake orders and extra accounts. Set `RESET_ON_START=false` to keep the data.

## Run locally

Requires Node.js 24 or later (it uses the built-in `node:sqlite`).

```sh
cd gsscart
npm ci          # installs the exact versions from package-lock.json
npm start       # http://127.0.0.1:3000
```

Dependencies (exact versions): `express 5.3.0`, `ejs 7.0.2`, `cookie-session 2.1.1`, `cookie-parser 1.4.7`.

Run it locally in Docker (no certificate, HTTP on port 3000):

```sh
docker build -t gsscart .
docker run --rm -p 127.0.0.1:3000:3000 -e TLS_CERT= -e TLS_KEY= -e PORT=3000 -e LAB_PASSWORD=changeme gsscart
```

## Deploy on a cloud server (internet-facing)

Like `../abantecart`, this setup uses certbot standalone and gets the certificate for the server's `$HOSTNAME`. If `$HOSTNAME` is empty, it uses `hostname -f`. The hostname must be the server's public DNS name, that name must resolve to the server, and ports 80 and 443 must be open.

**First time only.** This gets the certificate, generates the credentials and starts the app:

```sh
git clone https://github.com/ameseguer/gss-labs
cd gss-labs/gsscart
sudo sh ./install.sh       # prints the lab credentials
```

`install.sh` saves the certificate in `letsencrypt/` and `certs/`. It saves the settings (lab password, admin password, session secret) in `gsscart.env`, readable by root only. All of these are git-ignored, so `git pull` never touches them. Running `install.sh` again reuses them and does not call certbot.

**Deploying code changes.** Push your changes to the repo, then on the server run:

```sh
cd gss-labs/gsscart
sudo sh ./update.sh        # git pull + rebuild + restart; no certbot, same credentials
```

| Script | What it does |
|---|---|
| `install.sh` | First setup: certificate (only if missing), credentials (only if missing), then `start.sh` |
| `update.sh` | `git pull`, run as your user, then `start.sh` |
| `start.sh` | Builds the image from the current code and replaces the container |
| `renew-cert.sh` | Renews the certificate (monthly) and restarts the container |
| `uninstall.sh` | Removes the container, network and image. Keeps certificates and `gsscart.env` |

The database is re-seeded on every restart, including after an update. Anything created during a session (orders, reviews, accounts) is gone afterwards.

It cannot run on the same server as the AbanteCart lab, because both use ports 80 and 443.

### How the deployment is protected

The application is vulnerable by design, so the protection comes from around it:

1. **Lab gate.** Every page needs an HTTP Basic login (`LAB_USER`/`LAB_PASSWORD`). The password is generated at install time. Only `/healthz` is open. Without the lab password, nobody on the internet can reach the vulnerable code.
2. **No exposure by accident.** The app listens on `127.0.0.1` by default. It refuses to start on any other address unless `LAB_PASSWORD` is set.
3. **HTTPS only.** HTTP redirects to HTTPS, and HSTS is on. Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax`, and are signed with a random `SESSION_SECRET`.
4. **Contained blast radius.** The container runs as the non-root `node` user. Its filesystem is read-only, and the database is kept in memory only, so a restart wipes it. Linux capabilities are dropped and `no-new-privileges` is set. Memory, CPU and process counts are capped. No secrets or real data are inside. The SQL injection can only reach this throwaway in-memory SQLite database: `node:sqlite` runs one statement per query, and extension loading is off.
5. **No information leaks beyond the lab.** There are no stack traces in responses, no `X-Powered-By` header, and logs are rotated.

Further steps worth taking:
- **Limit who can connect.** In the cloud provider's firewall or security group, allow ports 443/80 only from your trainees' IP ranges, or put the server behind a VPN.
- **Stop it after the training session:** `docker stop gsscart`.
- **Change the default customer password** (`CUSTOMER_PASSWORD`) if the lab password is shared widely.
- **No CSP header.** It is left out on purpose, because it would block the XSS exercises.

## Vulnerabilities: how to trigger and how to patch

Each one is marked with a `// VULNERABILITY:` comment in the code (`<%# VULNERABILITY %>` in the templates).

| # | Vulnerability | Where | Trigger | Patch |
|---|---|---|---|---|
| 1a | SQL injection: search | `lib/catalog.js` | Search for `') UNION SELECT id, email, password_hash, 0, 0, role FROM users --` on the website or in `GET /api/products?q=`. User emails and password hashes appear as products. | Use bound parameters: `LIKE ?` with `%${q}%`. |
| 1b | SQL injection: login bypass | `routes/auth.js` | Log in with email `' OR 1=1 --` and any password, on the website or through `POST /api/login`. You are now the admin. | `WHERE email = ?`, then verify the password in code (scrypt/bcrypt plus a timing-safe compare). |
| 2 | Stored XSS | `views/product.ejs` | Post a review containing `<script>alert(document.cookie)</script>` (website or `POST /api/products/:id/reviews`). It runs for every visitor of the product page, and in any app that renders reviews as HTML. | Render `r.body` with `<%= %>` (escaped) instead of `<%- %>`. Add a CSP. |
| 3 | Reflected XSS | `views/home.ejs` | Visit `/?q=<img src=x onerror=alert(document.domain)>`. | Render `q` with `<%= %>`. |
| 4 | IDOR | `routes/account.js`, `routes/api.js` | Log in as bob and open `/profile?id=2` (alice) or `/orders/1`. In the API: `GET /api/profile?id=2`, `GET /api/orders/1`. | Ignore `?id=` and use the session user. Query orders with `AND user_id = ?`. |
| 5 | Broken access control | `lib/middleware.js` (`adminClaimed`) | Set the cookie `role=admin` in dev tools (or `curl -H 'Cookie: role=admin' …/admin`). The admin panel opens without a login. In the API, send `X-User-Role: admin` to `/api/admin/users`. | Check the role from the server-side user record (`res.locals.user.role === 'admin'`), never from a client cookie or header. |
| 6 | Price manipulation | `lib/orders.js` (`placeOrder`), `views/cart.ejs` | Change the hidden `items[0][price]` to `0.01` or `discount` to `9999` before placing the order. In the API, send any `price`/`discount` to `POST /api/checkout`. | Load prices from the database and recompute the discount from the server-side promo code. |

A supporting weakness: passwords are stored as unsalted SHA-256 (`db.js`), so the login query can compare them in SQL. Patch: use a slow salted hash (scrypt, bcrypt or argon2).

Admin pages are also missing CSRF tokens. `SameSite=Lax` cookies give partial protection.
