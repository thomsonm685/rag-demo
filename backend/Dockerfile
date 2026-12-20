FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Maintenance scripts — seeding the first account, checking email config — are
# TypeScript under scripts/ and need tsx. Both the dev dependencies and that
# directory are dropped from the runtime image below, so they get a stage of
# their own: `docker compose run --rm seed …` targets this one.
FROM build AS tools

# Pruning in its own stage keeps the dev dependencies intact in `build`, which is
# what `tools` is built from.
FROM build AS pruned
RUN npm prune --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=pruned /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
EXPOSE 3000
USER node
CMD ["node", "dist/server.js"]
