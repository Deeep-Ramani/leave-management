# Redis integration (optional)

Adds Redis for **shared rate-limit counters** (`RATE_LIMIT_STORE=redis`) and provides the connection the BullMQ
integration uses. Core runs without it: rate limiting is in-memory and `/health/ready` reports
`redis: "disabled"`. Follow the steps in order; each ends with a check.

> Prefer the Claude skill? `redis-integration` (in `.claude/skills/`) runs these steps and then reviews your
> setup against Redis best practices. This README is the manual path.

## When to use this

- You run **more than one API instance** and want one shared rate limit instead of one per instance.
- You are going to install the **BullMQ** integration (it requires this one).

If you run a single API instance and no BullMQ, skip this. In-memory rate limiting is correct for one server.

## Prerequisites

| Need                                                | How to check                             |
| --------------------------------------------------- | ---------------------------------------- |
| Project already runs on core (`pnpm dev` works)     | `curl http://localhost:5200/health/live` |
| Node 22.13+ (`.nvmrc` pins 24) and pnpm 12          | `node -v`, `pnpm -v`                     |
| Docker (local Redis), or a Redis you can reach      | `docker --version`                       |
| For production: a managed Redis or a private server | See "Production" below                   |
| A clean git working tree                            | `git status`                             |

## Step 1: Copy the files

From the repo root:

```bash
cp integrations/redis/src/config/redis.ts                              src/config/redis.ts
cp integrations/redis/src/common/middlewares/redis-rate-limit-store.ts src/common/middlewares/redis-rate-limit-store.ts
cp integrations/redis/tests/redis.test.ts                              tests/unit/redis.test.ts
```

Do not edit the copied files. Check: `git status` shows three new files.

## Step 2: Install the packages

Versions are pinned in `deps.json`:

```bash
pnpm add ioredis@6.0.0 rate-limit-redis@6.0.1
```

Check: both appear under `dependencies` in `package.json`.

## Step 3: Run Redis

**Local (Docker).** Merge `integrations/redis/docker-compose.snippet.yml` into `docker-compose.yml`. The snippet
has four parts (the `redis` and `redis-test` services, the `redis_data` volume, a `REDIS_URL` env for the app
containers, and a `depends_on` for `api`; the comments in the file say where each goes). Then:

```bash
docker compose up -d redis
docker compose ps            # redis should be "healthy"
redis-cli -p 6382 ping       # PONG  (or: docker compose exec redis redis-cli ping)
```

The dev container listens on host port **6382** (set `REDIS_PORT` to change it) and has **no password**. That is
for a laptop only.

**No Docker?** Run any Redis 6+ you can reach and note its URL.

## Step 4: Configure environment

Add to **`.env`** (see `env.fragment`):

```bash
RATE_LIMIT_STORE=redis
REDIS_URL=redis://localhost:6382
```

| Variable           | Required                                                   | Notes                                                    |
| ------------------ | ---------------------------------------------------------- | -------------------------------------------------------- |
| `RATE_LIMIT_STORE` | no (default `memory`)                                      | `redis` shares counters across instances                 |
| `REDIS_URL`        | yes when `RATE_LIMIT_STORE=redis` or `QUEUE_DRIVER=bullmq` | `redis://[:password@]host:port`; use `rediss://` for TLS |

Also add the variable **names** (no secrets) to `.env.example`.

## Step 5: Verify

1. `pnpm typecheck && pnpm lint` passes.
2. Redis is running (Step 3), then run the Redis test with the store enabled:

   ```bash
   RATE_LIMIT_STORE=redis pnpm test
   ```

   Expected: `redis.test.ts` passes 3 of 3 (connects, rate-limit store counts and resets, readiness shows Redis).
   Note: rate limiting is always in-memory when `NODE_ENV=test`, so the store is exercised by this test directly.

3. Start the API: `pnpm dev`, then:

   ```bash
   curl -s localhost:5200/health/ready
   ```

   Expected: `"redis":"connected"`.

4. Prove the limit is shared. Call a rate-limited route more than `AUTH_RATE_LIMIT_MAX` (default 10) times:

   ```bash
   for i in $(seq 1 12); do curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:5200/api/v1/auth/login \
     -H 'Content-Type: application/json' -d '{"email":"x@example.com","password":"wrong-password"}'; done
   ```

   Expected: `401` for the first 10, then `429`. Check the counters exist: `redis-cli -p 6382 --scan --pattern 'rl:*'`.

5. Resilience check: `docker compose stop redis`, then `curl -i localhost:5200/health/ready`.
   Expected: HTTP 503 with `"redis":"disconnected"`. Start Redis again: it returns to 200 without restarting the
   API. (What the rate limiter itself does while Redis is down is a decision to make: see the best-practices
   file.)

## What you should see when it is wrong

| Symptom                                                       | Cause and fix                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| Startup: "REDIS_URL is required when RATE_LIMIT_STORE=redis…" | Add `REDIS_URL` to `.env`                                          |
| Startup: "Redis integration is not installed"                 | Step 1 not done                                                    |
| `Cannot find package 'ioredis'`                               | Step 2 not done                                                    |
| `/health/ready` is 503, `redis: "disconnected"`               | Redis not running, wrong port or URL, firewall, or auth failed     |
| `NOAUTH` / `WRONGPASS`                                        | Put the password in `REDIS_URL`                                    |
| Every user gets 429 behind a load balancer                    | Set `TRUST_PROXY_HOPS` to the real number of proxies               |
| Limits not shared                                             | `RATE_LIMIT_STORE` still `memory`, or running with `NODE_ENV=test` |

More cases: `.claude/skills/redis-integration/references/troubleshooting.md`.

## Production

- Do **not** expose Redis to the internet. Private network only, and require a password or ACL user.
- Use TLS: `REDIS_URL=rediss://:password@host:6380`.
- Keep `REDIS_URL` in your secret manager, never in git.
- If BullMQ shares this instance, set `maxmemory-policy noeviction`. A pure cache wants `allkeys-lru`, so do not
  mix the two on one instance.
- Settings and commands: `.claude/skills/redis-integration/references/redis-config.md`. Checklist:
  `.claude/skills/redis-integration/references/best-practices.md`.

## Roll back

```bash
rm src/config/redis.ts src/common/middlewares/redis-rate-limit-store.ts tests/unit/redis.test.ts
pnpm remove ioredis rate-limit-redis
```

and set `RATE_LIMIT_STORE=memory` (or delete the line). Do this only if BullMQ is not installed. Remove
BullMQ first, since it depends on Redis.

## In CI

The `redis-integration` job in `.github/workflows/ci.yml` does Steps 1 and 2 against a Redis service container and
runs the test, so this folder cannot rot unnoticed.
