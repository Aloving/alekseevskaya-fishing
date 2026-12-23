FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY dist ./dist
COPY dist-server/server.mjs ./dist-server/server.mjs
COPY server/migrations ./server/migrations
COPY data ./data
EXPOSE 3095
CMD ["node", "dist-server/server.mjs"]
