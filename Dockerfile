FROM node:26-alpine

WORKDIR /app

COPY package.json ./package.json

COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev

COPY server ./server
COPY src/shared/matchCore ./src/shared/matchCore

ENV NODE_ENV=production
ENV PORT=8787
ENV HOST=0.0.0.0
ENV SNAPSHOT_EVERY_TICKS=3

EXPOSE 8787
CMD ["node", "server/index.mjs"]
