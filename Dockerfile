# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app

# ---- build: install all deps, generate the Prisma client, compile TS → dist/
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
# `prisma generate` doesn't connect to the DB; the URL only has to be present.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm prisma:generate \
 && pnpm build

# ---- migrate: one-off image that applies migrations (has the Prisma CLI, a dev dependency).
#      Used by the `migrate` service in docker-compose.yml / a release step in CI/CD.
FROM build AS migrate
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# ---- prod-deps: production dependencies only (no Prisma CLI, TypeScript, ESLint, ...)
FROM build AS prod-deps
RUN pnpm prune --prod --ignore-scripts

# ---- runtime: compiled output + production deps, non-root user
FROM base AS runtime
ENV NODE_ENV=production

RUN addgroup -S app && adduser -S app -G app \
 && mkdir -p /app/logs && chown app:app /app/logs

COPY --from=prod-deps --chown=app:app /app/package.json ./
COPY --from=prod-deps --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist

USER app
EXPOSE 5200

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5200/health/live > /dev/null || exit 1

# `node` receives SIGTERM directly (compose `init: true`), so graceful shutdown runs.
# With the BullMQ integration the worker uses the same image: node --import ./dist/instrument.js dist/worker.js
CMD ["node", "--import", "./dist/instrument.js", "dist/server.js"]
