---
name: redis-integration
description: Use when the user wants to enable, configure, review or troubleshoot Redis in this project — e.g. "share rate limits across instances", "set RATE_LIMIT_STORE=redis", "add Redis", "Redis is down, what happens", "readiness shows redis disconnected", "should I add caching", "Redis security/eviction/TLS". Installs the optional integrations/redis adapter deterministically, then applies Redis best practices. BullMQ has its own skill (bullmq-integration) and depends on this one.
---

# Redis integration

## Goal

Redis is used only where it earns its place: shared rate-limit counters (and, if installed, the BullMQ connection). It is private, authenticated, sized and monitored, and the app degrades predictably when it is down. Two jobs, in order: **install** the adapter (mechanical), then **review** against best practices (judgement).

Core ships with in-memory rate limiting and no Redis dependency. The adapter lives in `integrations/redis/` and is not compiled or installed until copied in. `integrations/redis/` is the single source of truth: never retype adapter code from memory or from this skill.

## Precedence

- `security-coverage` wins on rate-limit policy and what may be logged. This skill covers the Redis side only (store, connection, failure behaviour).
- `bullmq-integration` owns queue behaviour. Install this skill's integration first when BullMQ is wanted.
- Never edit `integrations/redis/src/` as part of an install. Adapter changes are a separate change with their own tests.

## Phase 1: Discover (read-only)

Run `bash .claude/skills/redis-integration/scripts/check-redis.sh`. It reports, without changing anything: whether the adapter files are installed, whether `ioredis` and `rate-limit-redis` are in `package.json`, which of `RATE_LIMIT_STORE`, `QUEUE_DRIVER`, `REDIS_URL` are set in `.env` (names and driver values only, never the URL), and any `ioredis` import outside the adapter.

Also read `src/config/env.ts`, `src/config/redis-lifecycle.ts` and `src/common/middlewares/rate-limit.middleware.ts` to confirm the wiring still matches `integrations/redis/README.md`. If not, stop and report the difference.

Ask the user only what the files cannot answer:

1. Why Redis: shared rate limits across several API instances, BullMQ, or both? If there is one API instance and no BullMQ, recommend leaving core as is.
2. Where Redis runs: local Docker, managed service (ElastiCache, Upstash, Redis Cloud), or self-hosted? This decides TLS and password.
3. Is the same Redis instance also used for BullMQ or for caching? See "Sharing an instance" in `references/best-practices.md`.

## Phase 2: Install (deterministic; skip if already installed)

Follow `integrations/redis/README.md` exactly:

1. Copy the files in its table to their destinations. Do not modify them.
2. `pnpm add` the exact versions in `integrations/redis/deps.json`.
3. Merge `integrations/redis/env.fragment` into `.env` and add the same names to `.env.example`. Never write a real password into a committed file.
4. Merge `docker-compose.snippet.yml` for local development (or point `REDIS_URL` at the managed instance).

If a step does not match what is on disk, stop and report. Do not improvise. Running the install twice must give an identical diff.

## Phase 3: Review against best practices

Walk `references/best-practices.md` against the real project. Report each item as done, missing or not applicable, and apply only what the user agrees to. Server-side settings (password, TLS, eviction policy, network rules) are configuration outside the repo: give the commands from `references/redis-config.md` and let the user apply them. Do not change a managed Redis yourself.

Minimum bar before calling it done:

- Redis is not reachable from the internet and requires a password (or ACL user); production uses `rediss://`.
- The eviction policy matches the use (`noeviction` if BullMQ shares the instance).
- The app's behaviour when Redis is down is known and tested, not assumed (see `references/best-practices.md`).
- `REDIS_URL` exists only in the runtime environment.

## Phase 4: Verify

1. `pnpm typecheck && pnpm lint`
2. Start Redis, then run the integration test: `RATE_LIMIT_STORE=redis pnpm test`.
3. Start the app: `GET /health/ready` must show `"redis": "connected"`. Stop Redis: it must show `"disconnected"` with 503, and recover when Redis returns.
4. Without the adapter files, `RATE_LIMIT_STORE=redis NODE_ENV=development pnpm dev` must fail with the "Redis integration is not installed" message.

If a step cannot run (no Redis available), say it was not verified. Do not report it as passing.

## References

- `references/best-practices.md`: the checklist and reasons, plus caching guidance.
- `references/redis-config.md`: redis.conf / managed-service settings and local Docker hardening.
- `references/troubleshooting.md`: symptom to cause to fix.
