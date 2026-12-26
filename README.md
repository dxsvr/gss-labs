# gss-labs

Hands-on security training labs. The lab in this repository is **GSSCart**: an online shop that is vulnerable on purpose, used to practise finding and fixing common web and API flaws.

> **Warning:** GSSCart contains real, exploitable vulnerabilities. Run it only for training, use dummy data, and never copy its code into a real application.

## What GSSCart is

A small e-commerce site (Node.js, Express, SQLite) with a catalog, search, product reviews, a cart with promo codes, checkout, customer accounts and an admin panel. It also has a JSON API for a mobile app, which shares the same code and flaws as the website.

Vulnerabilities included:

| Vulnerability | Example |
|---|---|
| SQL injection | Product search and login bypass |
| Stored and reflected XSS | Product reviews, search box |
| IDOR | Viewing other customers' profiles and orders |
| Broken access control | Admin access from a client cookie or header |
| Price manipulation | Changing prices or discounts at checkout |

Each flaw is marked with a `VULNERABILITY` comment in the code. How to trigger and patch each one is in [gsscart/README.md](gsscart/README.md).

The vulnerable app is protected from the internet by a password gate, HTTPS and a locked-down container. The database is reset on every restart.

## Install on a cloud instance

### Requirements

- A Linux VM (for example AWS EC2, Azure or GCP) with **Docker**, **git** and **openssl** installed
- A **public DNS name** pointing to the VM, set as the VM's hostname (`hostname -f` must return it)
- **Ports 80 and 443** open in the firewall or security group. Port 80 is needed for the Let's Encrypt certificate.

### Steps

```sh
git clone https://github.com/dxsvr/gss-labs.git
cd gss-labs/gsscart
sudo sh ./install.sh
```

`install.sh` does the following:

1. Gets a free HTTPS certificate from Let's Encrypt for the VM's hostname.
2. Generates the lab gate password, admin password and session secret, and saves them in `gsscart.env` (readable by root only).
3. Builds the Docker image and starts the `gsscart` container on ports 80 and 443.

When it finishes, it prints the URL and logins. They are also saved in `gsscart/lab-credentials.txt`:

```
URL:            https://<your-hostname>/
Lab gate login: lab / <generated>
GSSCart admin:  admin@gsscart.local / <generated>
Customers:      alice@example.com, bob@example.com / Customer123!
```

Open the URL, enter the lab gate login in the browser prompt, and the shop appears.

### Manage the lab

Run these from `gss-labs/gsscart`:

| Command | What it does |
|---|---|
| `sudo sh ./update.sh` | Pulls the latest code, rebuilds and restarts. Keeps the certificate and passwords. |
| `sudo sh ./start.sh` | Rebuilds and restarts with the current code. |
| `sudo sh ./renew-cert.sh` | Renews the certificate. Run monthly, for example from cron. |
| `docker stop gsscart` / `docker start gsscart` | Stops or starts the lab. |
| `sudo sh ./uninstall.sh` | Removes the container and image. Keeps the certificate and `gsscart.env`. |

### Recommendations

- Allow ports 80 and 443 only from your trainees' IP addresses.
- Stop the lab after each training session.
- Don't run another site on ports 80 and 443 on the same VM.

## Run locally

Needs Node.js 24 or later:

```sh
cd gsscart
npm ci
npm start    # http://127.0.0.1:3000
```

## More documentation

- [gsscart/README.md](gsscart/README.md): routes, seeded accounts, security design, and each vulnerability with how to trigger and patch it
- [gsscart/MOBILE_API.md](gsscart/MOBILE_API.md): mobile app API reference

## License

MIT. See [LICENSE](LICENSE).
