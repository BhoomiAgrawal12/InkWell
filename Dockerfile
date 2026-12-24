# --- build the React client (and compile better-sqlite3 if no prebuilt binary matches)
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install -g npm@11.6.2 && npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# --- runtime: Express serves the API and the built client from one process
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3001 DATABASE_FILE=/app/data/ajaia.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json ./
COPY server/src ./server/src
EXPOSE 3001
CMD ["node", "--import", "tsx", "server/src/index.ts"]
