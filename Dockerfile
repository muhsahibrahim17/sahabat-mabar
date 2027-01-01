FROM node:26-alpine

WORKDIR /app

# Install dependency server saja (tanpa bundle React/Three.js)
COPY server/package*.json ./server/
RUN npm --prefix server install --omit=dev --no-audit --no-fund

# Salin server dan physics core bersama
COPY server/ ./server/
COPY src/shared/matchCore/ ./src/shared/matchCore/

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    SNAPSHOT_EVERY_TICKS=3 \
    MAX_ROOMS=50

EXPOSE 8787

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1

CMD ["node", "server/index.mjs"]