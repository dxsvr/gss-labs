#!/bin/sh
# GSSCart + LetsEncrypt on Docker - first-time setup.
# Run with sudo: certbot writes the certificate files as root.
#
#   sudo sh ./install.sh
#
# Like ../abantecart, the certificate is issued for $HOSTNAME, so the server's
# hostname must be its public DNS name. Under `sudo sh`, $HOSTNAME is often
# empty, so it falls back to `hostname -f`.
#
# Steps 1 and 2 run only once: when a certificate or gsscart.env already
# exists it is reused. To deploy code changes later, use update.sh.
#
# Optional environment variables (first run only):
#   LAB_USER / LAB_PASSWORD   lab gate login (password generated if not set)
#   ADMIN_PASSWORD            GSSCart admin password (generated if not set)
set -eu
cd "$(dirname "$0")"

DOMAIN="${HOSTNAME:-$(hostname -f)}"
echo "Using hostname: $DOMAIN"

# 1. Certificate - only if there is none yet (certbot needs port 80 free).
if [ -f "./letsencrypt/etc/live/$DOMAIN/fullchain.pem" ]; then
  echo "Certificate for $DOMAIN already exists - skipping certbot."
else
  mkdir -p letsencrypt/etc letsencrypt/var/lib
  docker run -it --rm --name certbot-gsscart \
    -p 80:80 \
    -v "$PWD/letsencrypt/etc:/etc/letsencrypt" \
    -v "$PWD/letsencrypt/var/lib:/var/lib/letsencrypt" \
    certbot/certbot certonly --standalone -d "$DOMAIN"
fi

# Copy the certificate where the app container can read it (uid 1000 = node).
mkdir -p certs
cp "./letsencrypt/etc/live/$DOMAIN/fullchain.pem" ./certs/fullchain.pem
cp "./letsencrypt/etc/live/$DOMAIN/privkey.pem" ./certs/privkey.pem
chown 1000:1000 ./certs/privkey.pem ./certs/fullchain.pem
chmod 600 ./certs/privkey.pem

# 2. Credentials - generated once and kept in gsscart.env (root only).
if [ -f gsscart.env ]; then
  echo "gsscart.env already exists - keeping the current credentials."
else
  LAB_USER="${LAB_USER:-lab}"
  LAB_PASSWORD="${LAB_PASSWORD:-$(openssl rand -base64 18 | tr -d '/+=')}"
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -base64 12 | tr -d '/+=')}"
  (
    umask 077
    cat > gsscart.env <<EOF
LAB_USER=$LAB_USER
LAB_PASSWORD=$LAB_PASSWORD
ADMIN_PASSWORD=$ADMIN_PASSWORD
SESSION_SECRET=$(openssl rand -hex 32)
PUBLIC_HOST=$DOMAIN
EOF
    cat > lab-credentials.txt <<EOF
URL:            https://$DOMAIN/
Lab gate login: $LAB_USER / $LAB_PASSWORD
GSSCart admin:  admin@gsscart.local / $ADMIN_PASSWORD
Customers:      alice@example.com, bob@example.com / Customer123!
EOF
  )
fi

# 3. Build and start the container.
sh ./start.sh

echo
echo "GSSCart is running. Credentials ($PWD/lab-credentials.txt, root only):"
cat lab-credentials.txt
