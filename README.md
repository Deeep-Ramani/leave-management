# Express + Prisma + PostgreSQL Backend Boilerplate

A ready-to-use backend to start a new project from. It has login, roles, file uploads, background jobs, API docs and tests already working, written in TypeScript.

**Stack:** Node.js 22+, Express 5, TypeScript, Prisma 7, PostgreSQL, Zod, JWT, Argon2, Winston, pnpm.

## Quick start

You need: **Node.js 22.13 or newer**, **Docker**, and **Git**.

```bash
# 1. Install pnpm (comes with Node through corepack)
#    Node 25+ does not bundle corepack: run `npm i -g pnpm` instead.
corepack enable

# 2. Install packages
pnpm install

# 3. Create your settings file
cp .env.example .env
#    Open .env and set JWT_ACCESS_SECRET to a random value:
#    openssl rand -base64 48

# 4. Start the database
docker compose up -d postgres

# 5. Create the tables and the Prisma client
pnpm prisma:generate
pnpm prisma:migrate

# 6. Add demo data (roles, users, departments, projects)
pnpm seed

# 7. Start the API
pnpm dev
```

Check it works:

- Health: <http://localhost:5200/health/live>
- API docs (Swagger): <http://localhost:5200/docs>

Demo logins (password is `SEED_USER_PASSWORD` in `.env`, default `Passw0rd!`):

| Email             | Role     |
| ----------------- | -------- |
| admin@bopl.dev    | admin    |
| manager@bopl.dev  | manager  |
| employee@bopl.dev | employee |

Try it: `POST /api/v1/auth/login` with an email and password. Use the `accessToken` as `Authorization: Bearer <token>` on other requests.

## Common commands

| Command                                        | What it does                                               |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                                     | Run the API and restart on file changes                    |
| `pnpm build` then `pnpm start`                 | Build and run for production                               |
| `pnpm prisma:generate`                         | Rebuild the Prisma client. Run after every schema change   |
| `pnpm prisma:migrate`                          | Create and apply a migration after editing `schema.prisma` |
| `pnpm prisma:studio`                           | Open a web page to browse the database                     |
| `pnpm seed`                                    | Add demo data (refuses to run in production)               |
| `pnpm lint` / `pnpm format` / `pnpm typecheck` | Code checks                                                |
| `pnpm test`                                    | Run the tests (see below)                                  |
| `docker compose up --build`                    | Run the whole stack (database, migrations, API) in Docker  |

### Running the tests

```bash
cp .env.test.example .env.test
docker compose --profile test up -d postgres-test
pnpm test:migrate
pnpm test
```

Tests use their own database on port 5434 and refuse to run against anything that does not look like a test database.

## Project layout

```
src/
  app.ts, server.ts      Express app and process start
  config/                Settings (env.ts), database, logger, Swagger
  common/                Shared middlewares, utils, constants, validation
  modules/<feature>/     One folder per feature: routes, controller, service, validation
  jobs/                  Background jobs (runs in the API process by default)
  routes/                Mounts each feature under /api/v1 and /api/v2
  database/seeders/      Demo data
prisma/                  schema.prisma and migrations
integrations/            Optional add-ons: s3, redis, bullmq
tests/                   unit and integration tests
docs/                    Longer guides
```

The `department`, `project` and `report` modules are examples. Replace them with your own features.

## Add your own feature

1. Add a model to `prisma/schema.prisma`, then run `pnpm prisma:migrate`.
2. Copy a module in `src/modules/` (for example `department`) and rename it.
3. Mount its router in `src/routes/v1/index.ts`.
4. Add tests in `tests/integration/`.

With Claude Code you can say "add a Task entity with CRUD" and the `add-crud-module` skill does these steps. See [docs/claude-code.md](docs/claude-code.md).

## Settings (.env)

All settings are checked when the app starts. If one is wrong, the app stops and tells you which. `.env.example` explains every variable.

| Variable               | Needed? | Notes                                                        |
| ---------------------- | ------- | ------------------------------------------------------------ |
| `DATABASE_URL`         | Yes     | Matches the Docker database by default                       |
| `JWT_ACCESS_SECRET`    | Yes     | At least 32 random characters. Never keep the example value  |
| `CORS_ORIGIN`          | Yes     | Allowed website addresses, comma separated                   |
| `SMTP_*`, `EMAIL_FROM` | Yes     | Dummy values are fine until you send real email              |
| `QUEUE_DRIVER`         | No      | `inprocess` (default) or `bullmq`                            |
| `RATE_LIMIT_STORE`     | No      | `memory` (default) or `redis`                                |
| `STORAGE_DRIVER`       | No      | `local` (default) or `s3`                                    |
| `SENTRY_DSN`           | No      | Error tracking, only used when `NODE_ENV=production`         |
| `ENABLE_DOCS`          | No      | Swagger page. On by default, except in production            |
| `TRUST_PROXY_HOPS`     | No      | Set to `1` if the app sits behind one load balancer or proxy |

## Optional add-ons

The app runs without Redis or AWS. Add them only when you need them. Each folder has step-by-step instructions:

- [integrations/s3](integrations/s3/README.md): store uploads in S3 (or MinIO / R2)
- [integrations/redis](integrations/redis/README.md): share rate limits across servers
- [integrations/bullmq](integrations/bullmq/README.md): durable background jobs (needs Redis)

## Before you go to production

- [ ] Set `NODE_ENV=production`. This turns off Swagger and hides internal error messages.
- [ ] Set a strong, random `JWT_ACCESS_SECRET`. The app refuses to start in production with the example value.
- [ ] Set real `SMTP_*` values and a strong database password. Do not use `postgres/postgres`.
- [ ] Do not run `pnpm seed`. It creates well-known demo accounts.
- [ ] Set `CORS_ORIGIN` to your real website addresses only.
- [ ] Set `TRUST_PROXY_HOPS` to match your proxy setup, so rate limits use the real client address.
- [ ] Decide about open sign-up. `POST /api/v1/auth/register` is public and gives the `employee` role. Remove or protect it if your app is invite-only.
- [ ] File downloads: any logged-in user can download any uploaded file if they know its key. Add an owner check if files are private.
- [ ] Use S3 (or another shared store) for uploads. Local disk is lost when a container is replaced.
- [ ] Run more than one server? Use the Redis rate-limit store and BullMQ.
- [ ] Set `SENTRY_DSN` if you want error tracking.

## Troubleshooting

| Problem                                      | Fix                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Invalid environment configuration` on start | Read the list it prints. Compare your `.env` with `.env.example`                     |
| `Cannot find module .../generated/prisma`    | Run `pnpm prisma:generate`                                                           |
| Cannot connect to the database               | Run `docker compose up -d postgres`. Check the port in `DATABASE_URL` (default 5435) |
| `DEFAULT_ROLE_NOT_CONFIGURED` on register    | The roles are missing. Run `pnpm seed`                                               |
| Port 5200 already in use                     | Change `PORT` in `.env`                                                              |
| Tests refuse to run                          | `DATABASE_URL` in `.env.test` must point to a test database (name ends with `_test`) |

## More

- [docs/architecture.md](docs/architecture.md): how requests, login, roles and data work
- [docs/claude-code.md](docs/claude-code.md): the Claude Code skills, commands and agents
- [docs/removing-features.md](docs/removing-features.md): what you can safely delete
