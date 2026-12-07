---
description: Pattern-compliance review of the current branch diff
argument-hint: [base-branch — defaults to main]
---

You are reviewing the diff between the current branch and the base branch (default `main`, or `$ARGUMENTS` if provided) against this repo's real conventions (`README.md` and the existing `department`/`project`/`role` pattern). **Do not propose refactors unrelated to the diff.**

## Step 0 — Repo check

Confirm this is a git repository (`git rev-parse --is-inside-work-tree`). If it isn't, say so and stop.

## Step 1 — Survey

Run:

- `git status`
- `git diff <base>...HEAD --stat`
- `git log <base>..HEAD --oneline`

State in two sentences: what does this branch change, and which layers are touched (routes / controllers / services / validations / Prisma schema / tests / docs)?

## Step 2 — Pattern checks

For each touched file, verify against the relevant rule set:

### Routes (`src/modules/*/*.routes[.v2].ts`, `src/modules/*/*.routes[.v2].ts`)

- `authenticate` before `authorize(...)` / `requirePermission(PERMISSIONS.X)` before `validate(...)`.
- Every router line has a `registry.registerPath({...})` directly above it with the full mounted path (`/api/v1/.../{id}`) and the same Zod schemas `validate()` uses; `node .claude/skills/swagger-sync/scripts/verify_swagger.js` passes.
- New router registered in `src/routes/v1/index.ts` (re-mounted in `v2/index.ts`) and added to `ROUTERS` in `tests/integration/openapi.test.ts`.
- `/health` stays unversioned.
- A breaking contract change is added as a `v2` route, not a mutation of `v1` in place.

### Controllers (`src/modules/*/*.controller.ts`)

- Plain exported async functions, no classes, matching the template in `department.controller.ts`.
- Body wrapped in `try { ... } catch (error) { sendResponse.error(res, error); }`.
- No Prisma calls, no business logic — one service call.
- Replies only via `sendResponse.ok/created/accepted/paginated(res, data, messages.X)`.

### Services (`src/modules/*/*.service.ts`)

- Only file importing `prisma` for that resource — no repository/contract layer introduced. Prisma types/enums from `../generated/prisma/client.js`, not `@prisma/client`.
- Domain errors: `new ServiceError(HTTP_STATUS.X, ErrorCode.X)` — no English strings (messages live in `src/common/constants/messages.ts`), no bare status numbers.
- `update`/`delete` wrapped and `P2025` translated via `isPrismaNotFoundError` (`src/common/utils/prisma-errors.ts`), not left to throw raw Prisma errors.
- Logging: `logger.<level>('message', { meta })` — message first, no `console.*`.
- Sensitive fields excluded via explicit `select` or `toSafeUser()` — never assumed hidden.
- `Decimal` fields converted via `decimalToNumber()` before returning.

### Validations (`src/modules/*/*.validation.ts`)

- Zod 4 `{ body, query, params }` (`z.email()`, `z.uuid()`, `z.enum(PrismaEnum)`), reusing `common.validation.ts` where applicable; response schemas carry `.meta({ id })`.
- Types exported via `z.infer`, not hand-duplicated.

### Prisma schema (`prisma/schema.prisma`)

- UUID `@id @default(uuid()) @db.Uuid`, snake `@@map`/`@map`, `createdAt`/`updatedAt`.
- New domain enums are real Prisma `enum`s (imported from `src/generated/prisma/client.js`), not a parallel hand-rolled union. Connection URL stays in `prisma.config.ts`, not the schema.
- A new migration was generated (`prisma/migrations/`), not a hand-edited existing one.

### Tests (`tests/unit/**`, `tests/integration/**`)

- `node:test` + `supertest`, not Jest.
- New business-logic branches have a test.
- Integration tests use `loginAs()` (`tests/helpers/auth.ts`) rather than hand-rolling a token.

## Step 3 — Cross-cutting checks

- No new top-level `src/` folder that duplicates an existing bucket.
- ESM: relative imports end in `.js`, type-only imports use `import type`.
- Response envelope stays `{ success, statusCode, message, data, meta? }` / `{ success: false, statusCode, code, message, errors?, requestId? }`, built only in `src/common/utils/send-response.ts`.
- Any new required env var is in `.env.example`, `.env.test.example`, `src/config/env.ts`'s Zod schema, and (if it has no default) `.github/workflows/ci.yml`'s `env:` block.
- Commit messages follow Conventional Commits, no `Co-Authored-By:` / "Generated with" trailers.
- If Docker/Husky files were touched: `Dockerfile`'s `runtime` stage still runs as `USER app` (non-root); `.husky/pre-commit` + `lint-staged` config still run eslint+prettier on staged files.

## Step 4 — Report

Group findings into:

- **❌ Must fix** — pattern violations, missing tests for new error branches, security risks.
- **⚠ Should fix** — minor drift, weak test coverage, inconsistent naming.
- **💡 Suggestions** — non-blocking improvements.

For each, cite `path:line` and the rule that's violated.

## Hard rules

- Only review the diff. Do not flag pre-existing code that wasn't touched.
- Do not propose refactors. The reviewer is not the implementer.
- If you can't access the diff (no base branch, detached HEAD, not a git repo), say so and stop.
- Output the report in markdown, ready to paste into a PR comment.
