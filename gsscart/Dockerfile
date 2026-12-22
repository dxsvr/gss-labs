FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js db.js ./
COPY lib ./lib
COPY routes ./routes
COPY views ./views
COPY public ./public

# Listen on all interfaces inside the container; TLS files are mounted at /certs.
# The database lives in /tmp (a tmpfs in install.sh) and is re-seeded on start.
ENV HOST=0.0.0.0 \
    HTTP_PORT=8080 \
    HTTPS_PORT=8443 \
    TLS_CERT=/certs/fullchain.pem \
    TLS_KEY=/certs/privkey.pem \
    DB_PATH=/tmp/gsscart.db

USER node
EXPOSE 8080 8443
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --no-check-certificate -O /dev/null https://127.0.0.1:8443/healthz || exit 1
CMD ["node", "server.js"]
