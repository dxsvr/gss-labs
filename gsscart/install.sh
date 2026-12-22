#!/bin/sh
# GSSCart + LetsEncrypt on Docker.
# Run with sudo: certbot writes the certificate files as root.
#
#   sudo sh ./install.sh
#
# Like ../abantecart, the certificate is issued for $HOSTNAME, so the server's
# hostname must be its public DNS name. Under `sudo sh`, $HOSTNAME is often
# empty, so it falls back to `hostname -f`.
#
# Optional environment variables:
#   LAB_USER / LAB_PASSWORD   lab gate login (password generated if not set)
#   ADMIN_PASSWORD            GSSCart admin password (generated if not set)
set -eu

DOMAIN="${HOSTNAME:-$(hostname -f)}"
echo "Using hostname: $DOMAIN"

LAB_USER="${LAB_USER:-lab}"
LAB_PASSWORD="${LAB_PASSWORD:-$(openssl rand -base64 18 | tr -d '/+=')}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -base64 12 | tr -d '/+=')}"
SESSION_SECRET="$(openssl rand -hex 32)"

docker network inspect gsscart >/dev/null 2>&1 || docker network create gsscart

# 1. Certificate (certbot needs port 80 free for a moment).
mkdir -p letsencrypt/etc letsencrypt/var/lib
docker run -it --rm --name certbot-gsscart \
  -p 80:80 \
  -v "$PWD/letsencrypt/etc:/etc/letsencrypt" \
  -v "$PWD/letsencrypt/var/lib:/var/lib/letsencrypt" \
  certbot/certbot certonly --standalone -d "$DOMAIN"

# 2. Copy the certificate where the app container can read it (uid 1000 = node).
mkdir -p certs
cp "./letsencrypt/etc/live/$DOMAIN/fullchain.pem" ./certs/fullchain.pem
cp "./letsencrypt/etc/live/$DOMAIN/privkey.pem" ./certs/privkey.pem
chown 1000:1000 ./certs/privkey.pem ./certs/fullchain.pem
chmod 600 ./certs/privkey.pem

# 3. Build and start GSSCart in a locked-down container.
docker build -t gsscart .
docker run -d --network gsscart --name gsscart \
  --restart unless-stopped \
  -p 80:8080 -p 443:8443 \
  -v "$PWD/certs:/certs:ro" \
  -e LAB_USER="$LAB_USER" \
  -e LAB_PASSWORD="$LAB_PASSWORD" \
  -e ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  -e SESSION_SECRET="$SESSION_SECRET" \
  -e PUBLIC_HOST="$DOMAIN" \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --cpus 0.5 --pids-limit 128 \
  --log-opt max-size=10m --log-opt max-file=3 \
  gsscart

umask 077
cat > lab-credentials.txt <<EOF
URL:            https://$DOMAIN/
Lab gate login: $LAB_USER / $LAB_PASSWORD
GSSCart admin:  admin@gsscart.local / $ADMIN_PASSWORD
Customers:      alice@example.com, bob@example.com / Customer123!
EOF
echo
echo "GSSCart is running. Credentials saved to $PWD/lab-credentials.txt (readable by root only):"
cat lab-credentials.txt
