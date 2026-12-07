---
name: security-coverage
description: Use when the user asks for a security audit, "check our security coverage", "harden the app", or wants to know what security gaps exist in this repo — as opposed to reviewing one PR's diff (that's the `reviewer` agent / `review` command). Walks every security-relevant surface this specific stack has (JWT/session, rate limiting, input validation, Prisma injection surface, secrets, logging, file uploads, dependencies, Docker) against what's actually implemented, and verifies behavior empirically rather than assuming a setting does what its name implies.
---

# Security coverage audit

This is a **coverage audit**, not a diff review — walk every domain below against the current state of the repo, not just recently changed files. Where a check requires runtime behavior (not just reading code), verify it empirically rather than trusting a setting's name.

## Authority and security baseline

This skill is the **single owner of security requirements**, for audits and for newly generated code. It takes priority over `auth-rbac`, `add-crud-module`, `error-handling`, `input-validation` and any stack skill whenever they conflict on a security point; follow this skill and tell the user. It does not decide structure, step order or file layout: for generated code that stays with `add-crud-module`, and this skill only checks the result.

Baseline for any code that is generated or changed (the other skills apply these and do not restate them):

1. **Default deny.** No entry point exists without an explicit access decision. `auth-rbac` decides who may call it and how it is enforced.
2. **No sensitive data out.** Passwords, tokens, hashes, internal ids and secrets are never returned, logged or echoed in errors. Output fields are chosen explicitly.
3. **No privilege from the client.** Role, owner, tenant and admin flags come from the verified identity or stored data, never from request fields.
4. **No unsafe queries.** No raw or unsafe query is built from request-derived text.
5. **No secrets in code, logs, responses or committed tests.**
6. **Errors expose no internals** (stack traces, queries, paths, config). `error-handling` owns the response shape.
7. **Uploads and auth routes are bounded:** server-side type and size checks, and the stricter rate limit on credential routes.

The domains below are the audit of whether these hold in this repo.

## Domains

### 1. Auth & session (`src/common/middlewares/auth.middleware.ts`, `rbac.middleware.ts`, `src/common/utils/jwt.ts`, `src/modules/auth/auth.service.ts`)

Already covered (verify still true): access token read from `Authorization: Bearer` header only, verified with the algorithm pinned to `HS256` plus `issuer`/`audience` checks (`src/common/utils/jwt.ts`); `authenticate` re-checks the user against the DB on every request (`authService.getSessionUser`) so a `tokenVersion` mismatch or `isActive: false` is caught immediately, not only at token expiry; `authorize(...roles)` / `requirePermission(PERMISSIONS.X)` (typed constants from `src/common/constants/permissions.ts`) run after `authenticate` and never issue their own query. Refresh tokens are opaque random strings stored only as SHA-256 hashes in `refresh_tokens`, rotated on every `/auth/refresh`; presenting an already-rotated token revokes the whole family (`REFRESH_TOKEN_REUSED`). `/auth/logout` revokes one family, `/auth/logout-all` every session; `SINGLE_DEVICE_LOGIN` revokes all refresh tokens and increments `tokenVersion` in one transaction. Passwords are Argon2id (`src/common/utils/password.ts`), and login burns a dummy verify for unknown emails so timing doesn't reveal registered accounts.

Check:

- Baseline item 1 holds: grep `src/modules/*/*.routes.ts` for any handler mounted without `authenticate`, and confirm each public one is deliberate (access rules themselves belong to `auth-rbac`).
- `JWT_ACCESS_SECRET` in every real deployment is not the `.env.example` placeholder (env.ts only enforces ≥32 chars) — unverifiable from the repo alone, ask/check the actual deployment env.
- `JWT_ACCESS_EXPIRES_IN` / `REFRESH_TOKEN_TTL_DAYS` are sane for the deployment's risk profile, and the daily `purge-expired-refresh-tokens` job (`src/jobs/schedules.ts`) is actually running: with `QUEUE_DRIVER=inprocess` the API runs it, with `bullmq` a worker process must be deployed.
- Permission checks use `PERMISSIONS.X` constants, never raw strings (the convention is owned by `auth-rbac`; this is the check).

### 2. Transport & headers (`src/app.ts`)

Already covered: `helmet()`, `cors({ origin: env.CORS_ORIGIN })` (an explicit comma-separated allowlist parsed in `env.ts`, not a wildcard reflection), JSON/urlencoded body size capped at `BODY_SIZE_LIMIT` (`src/common/constants/app.constants.ts`), `app.set('trust proxy', env.TRUST_PROXY_HOPS)`.

Check:

- `TRUST_PROXY_HOPS` defaults to `0`. If the app runs behind a load balancer/reverse proxy/CDN, it must equal the real hop count — too low and `req.ip` is the proxy's IP (rate limiting becomes one shared bucket); too high and clients can spoof `X-Forwarded-For` to dodge limits. Verify the deployment topology rather than assuming.
- `CORS_ORIGIN` entries are exact matches — confirm none is `*` and that they're the real deployed frontend origins, not placeholders.

### 3. Rate limiting (`src/common/middlewares/rate-limit.middleware.ts`)

Already covered: a global limiter (`RATE_LIMIT_MAX`/15min, default 100) and a tighter `authRateLimiter` (`AUTH_RATE_LIMIT_MAX`, default 10) — confirm the latter is actually applied to `register`/`login`/`refresh` in `src/modules/auth/auth.routes.ts`, not just defined. By default both use the in-memory store (one server). With `RATE_LIMIT_STORE=redis` (optional Redis integration, prefixes `rl:global:`/`rl:auth:`) counters are shared across API replicas; `NODE_ENV=test` always uses the in-memory store. Running several replicas on the in-memory store means each has its own counter: flag that. `/health` is mounted before the limiter on purpose (probes are never throttled).

Check:

- `NODE_ENV` is really `production` in deployments — under `test` the store silently becomes per-process.
- Behavior when Redis is down (only if `RATE_LIMIT_STORE=redis`; see the `redis-integration` skill): confirm what `express-rate-limit` does on a store error (fail open vs. 500) by exercising it, not by assuming.
- `standardHeaders: 'draft-8'` is set — confirm nothing downstream strips the `RateLimit` response headers.

### 4. Input validation & injection surface (`src/modules/*/*.validation.ts`, `src/modules/*/*.service.ts`)

Already covered: every route runs through `validate(...)` (Zod) before reaching a controller; Prisma's parameterized query builder means no hand-built SQL exists anywhere in this repo (confirmed: `grep -rn "queryRawUnsafe\|executeRawUnsafe" src --exclude-dir=generated` currently returns nothing; the only raw query is the tagged-template `SELECT 1` health check) — re-run that grep as part of this audit, don't just trust this note, since it can regress the moment someone adds a raw query for a report/analytics feature.

Check:

- Re-run the `$queryRawUnsafe`/`$executeRawUnsafe` grep above — if either appears, verify no part of the interpolated string is request-derived; prefer Prisma's safe `$queryRaw`/`$executeRaw` tagged-template variants instead.
- Every Zod schema field a client can control has an explicit type/format/length constraint — an object field typed `z.record(z.string(), z.unknown())` (e.g. `metadata` on `User`/`Department`/`Project`) accepts arbitrary JSON; confirm nothing downstream trusts a specific shape inside it without checking, and that it's never used to overwrite a field it shouldn't (e.g. `metadata` can't smuggle a `roleId` override — check the service spreads validated fields explicitly rather than `...data` the raw body into a Prisma `data:` object).
- Response DTOs never leak more than intended: `SAFE_USER_SELECT` (`user.service.ts`) and `toSafeUser()` (`sanitize-user.ts`) are the only two places allowed to decide what a `User` row exposes — if a new sensitive field is added to the `User` model, confirm both are updated, not assumed to auto-exclude it (Prisma has no field-level `select: false`, so a new field is included by default unless one of these two mechanisms is extended).

### 5. File uploads (`src/common/middlewares/upload.middleware.ts`, `src/modules/file/storage/s3-storage.service.ts`, `src/modules/file/file.controller.ts`)

Already covered: server-side MIME allowlist + size/count caps (`UPLOAD` in `src/common/constants/app.constants.ts`, Multer memory storage) plus a magic-byte check of the real content (`file-type`, `verifyFileContent`), so a spoofed `Content-Type` is rejected; uploaded keys are `${folder}/${randomUUID()}-${sanitizedOriginalName}`, so a client can't control the S3 key well enough to overwrite another object or path-traverse out of the bucket prefix.

Check:

- As of this writing, `file.controller.ts` only exposes upload (no download-by-key or delete-by-key route). **If a download or delete endpoint is added later**, its key must be scoped to a record the requesting user actually owns (e.g. looked up via a `fileKey` column on a resource the user has access to) — never accept a raw S3 key from the client and fetch/delete it unconditionally, or any authenticated user could read/delete any other user's file by guessing/enumerating keys.
- Confirm the S3 bucket itself isn't public-read — this repo generates signed URLs (`getSignedUrl`, 1-hour default expiry) specifically so the bucket doesn't need to be public; a public bucket would make that expiry meaningless.

### 6. Secrets & env (`src/config/env.ts`, `.env.example`, `.gitignore`, `.dockerignore`)

Already covered: env vars are Zod-validated at boot (`envSchema.safeParse`, fails fast with `process.exit(1)` on a missing/invalid required var; `JWT_ACCESS_SECRET` must be ≥32 chars); `.env`/`.env.test`/`.env.local` are excluded in both `.gitignore` and `.dockerignore`; `docker-compose.yml` reads secrets from `.env` (`env_file`) and hardcodes none.

Check:

- No secret is ever passed to the logger — the Winston logger (`src/config/logger.ts`, `logger.info(message, meta?)`) has **no redaction configured**. The request log (`request-context.middleware.ts`) records only method/url/status/duration, so this is low-risk today, but any `logger.*('...', { user })` / `{ body: req.body }` would write `password`, tokens or secrets verbatim to the console and to `logs/app-*.log`/`logs/error-*.log`. Grep the meta arguments (`grep -rn "logger\.\w\+(" src`) and confirm none pass a raw Prisma row or `req.body` through unsanitized.
- `docker history` on the built image doesn't show a secret baked into a layer — the `build` stage only `COPY`s `package.json`/`pnpm-lock.yaml`/`pnpm-workspace.yaml`/`tsconfig.json`/`prisma.config.ts`/`prisma`/`src`, and `.dockerignore` excludes `.env*`; verify rather than assume after any Dockerfile edit.

### 7. Logging & error exposure (`src/common/middlewares/error.middleware.ts`)

Already covered: every error goes through `sendResponse.error` (`src/common/utils/send-response.ts`) → `resolveError` (`src/common/utils/resolve-error.ts`); an unexpected error's real message reaches the client only when `NODE_ENV !== 'production'` (otherwise the generic `INTERNAL_SERVER_ERROR` message plus a `requestId`); 5xx are always logged via `logger.error('Unhandled error', { err, ... })` and reported to Sentry via `src/common/utils/error-reporter.ts` (only when `SENTRY_DSN` is set and `NODE_ENV=production`; 4xx never reported); Zod errors return field-level messages; known Prisma codes (P2025/P2002/P2003/P2023) map to specific `ErrorCode`s instead of leaking a raw Prisma message.

Check:

- Any new `throw new ServiceError(...)` relies on the `src/common/constants/messages.ts` message for its `ErrorCode`, and any custom message/`details` passed is safe to show a client (no table/column names, no library internals) — it's sent as-is.
- Nothing but `src/instrument.ts` and `src/common/utils/error-reporter.ts` imports `@sentry/node`, and `SENTRY_TRACES_SAMPLE_RATE` isn't raised without deciding to send request data to Sentry.
- `/health`, `/health/live`, `/health/ready` (unversioned, unauthenticated) report only `connected`/`disconnected` — no hosts, versions or error messages.
- `/docs` + `/docs/openapi.json` are off in production unless `ENABLE_DOCS=true` was set deliberately.

### 8. Dependency & supply chain (`package.json`, `pnpm-lock.yaml`)

Already covered: `.github/workflows/ci.yml` runs `pnpm audit --prod --audit-level high` on every push/PR, and `renovate.json` configures automated dependency updates.

Check:

- Run `pnpm audit` (including dev deps and moderate severity) manually and read the output — CI only fails on high+ production advisories.
- Read `renovate.json` and confirm major bumps are not merged automatically (a peer-dependency version-skew break is easy to introduce with fully automatic updates).

### 9. Docker/runtime hardening (`Dockerfile`, `.dockerignore`, `docker-compose.yml`)

Already covered: multi-stage build (`build` → `migrate` one-off image → `prod-deps` with `pnpm prune --prod` → `runtime`); the final `runtime` stage runs as `USER app` (non-root) with no Prisma CLI/TypeScript; `init: true` in compose so SIGTERM reaches node for graceful shutdown; `.dockerignore` excludes `node_modules`, `dist`, `coverage`, `logs`, `src/generated`, `.git`, `.github`, `.husky`, `.claude`, env files, `*.log`, `tests`.

Check:

- The final image still runs as `app`, not `root`, after any Dockerfile edit — easy to regress by adding a step after `USER app` that needs root and forgetting to switch back.
- No `ARG`/`ENV` in the Dockerfile carries a real secret value (build args persist in image history even if unused at runtime) — currently none do; re-check after any Dockerfile change.
- `docker-compose.yml`'s Postgres falls back to the dev password `postgres` and Postgres publishes its port (and Redis too, if the optional Redis snippet is merged, with no password) — fine for local-only compose, but confirm no deployment reuses this file verbatim against a reachable network.

## Hard rules

- Don't report a domain as "covered" because the relevant library/middleware is present — confirm it's configured the way its presence implies (e.g. `helmet()` alone isn't a CSP policy; `express-rate-limit` being present doesn't mean it's distributed across replicas).
- When a check requires runtime behavior (proxy IP handling, rate-limit bucket sharing across instances, signed-URL expiry), verify it by reasoning through the actual configured values or exercising it, not by reading a setting's name and assuming.
- Findings go through the same triage as any other review: state the concrete failure scenario (who can do what, with what data), not just "X should be checked."
- Re-run the greps this skill cites (`queryRawUnsafe`/`executeRawUnsafe`, logger meta arguments) rather than trusting that a past audit's "none found" is still true — code changes since.

## Reference

`src/app.ts` (transport/security middleware wiring), `src/common/middlewares/auth.middleware.ts` + `rbac.middleware.ts` + `src/common/utils/jwt.ts` + `src/common/utils/password.ts` + `src/modules/auth/auth.service.ts` (auth/session), `src/common/middlewares/rate-limit.middleware.ts` (rate limiting), `src/config/env.ts` (env validation), `src/common/utils/send-response.ts` + `resolve-error.ts` + `error-reporter.ts` + `src/instrument.ts` (error exposure/reporting), `src/modules/file/storage/s3-storage.service.ts` + `src/common/middlewares/upload.middleware.ts` (file uploads), `Dockerfile` + `.dockerignore` + `docker-compose.yml` (runtime hardening), `.claude/commands/review.md` / `.claude/agents/reviewer.md` (diff-level review — use alongside this, not instead of it).
