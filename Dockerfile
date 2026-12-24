# Optional: run the whole app as one container anywhere Docker works.
# Uses DATABASE_URL if you pass one, otherwise an embedded Postgres in /app/data.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install -g npm@11.6.2 && npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3001 PGLITE_DIR=/app/data/pglite
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json ./
COPY server/src ./server/src
EXPOSE 3001
CMD ["node", "--import", "tsx", "server/src/index.ts"]
