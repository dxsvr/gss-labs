# GSSCart: intentionally vulnerable e-commerce lab

GSSCart is a small online shop (Node.js, Express, SQLite, EJS) with **deliberate security flaws** for training. Its layout follows the AbanteCart lab in `../abantecart`: a catalog with categories, search, product reviews, a cart with promo codes, a mock checkout, customer accounts and an admin panel.

> **Warning:** the flaws are real and exploitable. Use dummy data only. Never reuse these patterns in real code.

## Project structure

```
gsscart/
├── server.js          # Express app: lab gate, sessions, TLS, error pages
├── db.js              # SQLite schema + auto-seeding (reset on every start)
├── lib/middleware.js  # lab gate, current user, login check, helpers
├── routes/
│   ├── shop.js        # /  (search, category filter), /product/:id, reviews
│   ├── auth.js        # /login, /register, /api/login, /api/register, /api/logout
│   ├── account.js     # /profile, /orders/:id
│   ├── cart.js        # /cart, /api/cart/add|remove|promo, /api/checkout
│   └── admin.js       # /admin, /admin/products
├── views/             # EJS templates (+ partials/header, partials/footer)
├── public/style.css
├── Dockerfile, install.sh, uninstall.sh, renew-cert.sh
└── package.json, package-lock.json
```

## Routes

| Page | API (form post or JSON) |
|---|---|
| `GET /login`: customer login | `POST /api/login` `{email, password}` |
| `GET /register` | `POST /api/register` `{first_name, last_name, email, password, phone?, address?}` |
| | `POST /api/logout` |
| `GET /cart` | `POST /api/cart/add` `{product_id, quantity}`, `POST /api/cart/remove`, `POST /api/cart/promo` `{code}` |
| | `POST /api/checkout` |
| `GET /profile`, `GET /orders/:id`, `GET /admin` | `POST /admin/products` |

API routes send JSON when the request uses `Content-Type: application/json`. HTML form posts get a redirect instead.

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

```sh
git clone https://github.com/ameseguer/gss-labs
cd gss-labs/gsscart
sudo sh ./install.sh       # prints and saves the lab credentials
sudo sh ./uninstall.sh     # remove
sudo sh ./renew-cert.sh    # renew the certificate (monthly)
```

It cannot run on the same server as the AbanteCart lab, because both use ports 80 and 443.

### How the deployment is protected

The application is vulnerable by design, so the protection comes from around it:

1. **Lab gate.** Every page needs an HTTP Basic login (`LAB_USER`/`LAB_PASSWORD`). The password is generated at install time. Only `/healthz` is open. Without the lab password, nobody on the internet can reach the vulnerable code.
2. **No exposure by accident.** The app listens on `127.0.0.1` by default. It refuses to start on any other address unless `LAB_PASSWORD` is set.
3. **HTTPS only.** HTTP redirects to HTTPS, and HSTS is on. Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax`, and are signed with a random `SESSION_SECRET`.
4. **Contained blast radius.** The container runs as the non-root `node` user. Its filesystem is read-only, and the database sits on a 64 MB `tmpfs` that is wiped on restart. Linux capabilities are dropped and `no-new-privileges` is set. Memory, CPU and process counts are capped. No secrets or real data are inside. The SQL injection can only reach this throwaway SQLite file: `node:sqlite` runs one statement per query, and extension loading is off.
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
| 1a | SQL injection: search | `routes/shop.js` | Search for `') UNION SELECT id, email, password_hash, 0, role FROM users --`. User emails and password hashes appear as products. | Use bound parameters: `LIKE ?` with `%${q}%`. |
| 1b | SQL injection: login bypass | `routes/auth.js` | Log in with email `' OR 1=1 --` and any password. You are now the admin. | `WHERE email = ?`, then verify the password in code (scrypt/bcrypt plus a timing-safe compare). |
| 2 | Stored XSS | `views/product.ejs` | Post a review containing `<script>alert(document.cookie)</script>`. It runs for every visitor. | Render `r.body` with `<%= %>` (escaped) instead of `<%- %>`. Add a CSP. |
| 3 | Reflected XSS | `views/home.ejs` | Visit `/?q=<img src=x onerror=alert(document.domain)>`. | Render `q` with `<%= %>`. |
| 4 | IDOR | `routes/account.js` | Log in as bob and open `/profile?id=2` (alice) or `/orders/1`. | Ignore `?id=` and use the session user. Query orders with `AND user_id = ?`. |
| 5 | Broken access control | `routes/admin.js` | Set the cookie `role=admin` in dev tools (or `curl -H 'Cookie: role=admin' …/admin`). The admin panel opens without a login. | Check the role from the server-side user record (`res.locals.user.role === 'admin'`), never from a client cookie. |
| 6 | Price manipulation | `routes/cart.js`, `views/cart.ejs` | Change the hidden `items[0][price]` to `0.01` or `discount` to `9999` before placing the order. | Load prices from the database and recompute the discount from the server-side promo code. |

A supporting weakness: passwords are stored as unsalted SHA-256 (`db.js`), so the login query can compare them in SQL. Patch: use a slow salted hash (scrypt, bcrypt or argon2).

Admin pages are also missing CSRF tokens. `SameSite=Lax` cookies give partial protection.
