#!/bin/sh
# Builds the GSSCart image from the current code and (re)creates the container.
# Uses the certificate in ./certs and the settings in ./gsscart.env created by
# install.sh. Called by install.sh and update.sh; run with sudo.
set -eu
cd "$(dirname "$0")"

if [ ! -f gsscart.env ] || [ ! -f certs/fullchain.pem ]; then
  echo "Missing gsscart.env or certs/ - run 'sudo sh ./install.sh' first." >&2
  exit 1
fi

docker build -t gsscart .
docker network inspect gsscart >/dev/null 2>&1 || docker network create gsscart

# Replace the running container (if any) with one from the new image.
docker rm -f gsscart >/dev/null 2>&1 || true
docker run -d --network gsscart --name gsscart \
  --restart unless-stopped \
  -p 80:8080 -p 443:8443 \
  -v "$PWD/certs:/certs:ro" \
  --env-file gsscart.env \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --cpus 0.5 --pids-limit 128 \
  --log-opt max-size=10m --log-opt max-file=3 \
  gsscart

# Remove old, now-unused image layers.
docker image prune -f >/dev/null
echo "GSSCart container started."
