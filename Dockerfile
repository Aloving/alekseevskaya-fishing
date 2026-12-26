# syntax=docker/dockerfile:1

# ---- Stage 1: build client (Vite) and server bundle (esbuild) inside the image ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:bundle

# ---- Stage 2: minimal runtime (no node_modules: server is a single bundled file) ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3095 \
    HOST=0.0.0.0
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-server/server.mjs ./dist-server/server.mjs
COPY --from=build --chown=node:node /app/server/migrations ./server/migrations
COPY --from=build --chown=node:node /app/data ./data
USER node
EXPOSE 3095
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3095/api/health || exit 1
CMD ["node", "dist-server/server.mjs"]
