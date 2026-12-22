#!/bin/sh
# Renews the LetsEncrypt certificate and restarts GSSCart with it.
# Certificates last 90 days; run monthly, e.g. from root's crontab:
#   0 4 1 * * cd /path/to/gss-labs/gsscart && sh ./renew-cert.sh
set -eu
DOMAIN="${HOSTNAME:-$(hostname -f)}"

docker stop gsscart
docker run --rm --name certbot-gsscart \
  -p 80:80 \
  -v "$PWD/letsencrypt/etc:/etc/letsencrypt" \
  -v "$PWD/letsencrypt/var/lib:/var/lib/letsencrypt" \
  certbot/certbot renew --standalone || true
cp "./letsencrypt/etc/live/$DOMAIN/fullchain.pem" ./certs/fullchain.pem
cp "./letsencrypt/etc/live/$DOMAIN/privkey.pem" ./certs/privkey.pem
chown 1000:1000 ./certs/privkey.pem ./certs/fullchain.pem
chmod 600 ./certs/privkey.pem
docker start gsscart
