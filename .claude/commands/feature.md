---
description: Build a new resource end-to-end (schema → validation → service → controller → routes → tests)
argument-hint: <resource-name> [— short description]
---

You are scaffolding a new resource called `$ARGUMENTS`. This repo is a **flat, non-modular** Express + Prisma boilerplate with **no repository abstraction layer** — services call `prisma.<model>` directly (see README). **Pause for confirmation after each step.** Match the patterns in `department`/`project`/`role` exactly — do not improvise.

Before starting, read these reference files to load the patterns:

- `src/modules/department/department.service.ts` (service shape: direct `prisma.<model>` calls, existence pre-checks, Prisma-error translation)
- `src/modules/department/department.controller.ts` (controller template: try/catch + `sendResponse.*`)
- `src/modules/department/department.routes.ts` (route template: `registry.registerPath` + router line)
- `src/modules/department/department.validation.ts` + `src/common/validations/common.validation.ts` (Zod 4 request + response schemas)
- `src/common/enums/error-code.enum.ts`, `src/common/constants/{messages,http-status,permissions}.ts`, `src/common/utils/service-error.ts`, `src/common/utils/prisma-errors.ts`

## Step 1 — Schema

Propose the Prisma model: `id String @id @default(uuid()) @db.Uuid`, snake-case `@@map`/`@map`, `createdAt`/`updatedAt` with `@map`, `Decimal(14,2)` for money, `Json` for free-form bags, real foreign keys + `@@index` matching sibling models. Show the diff for `prisma/schema.prisma`. Confirm, then run `pnpm prisma:migrate --name <change>` and `pnpm prisma:generate`.

## Step 2 — Codes, messages, permissions

Add `<RESOURCE>_NOT_FOUND` / `<RESOURCE>_ALREADY_EXISTS` (and `<RESOURCE>_IN_USE` if referenced elsewhere) to `src/common/enums/error-code.enum.ts`, their messages plus success messages to `src/common/constants/messages.ts`, and `<RESOURCES>_*` entries to `src/common/constants/permissions.ts`.

## Step 3 — Validation

`src/modules/<resource>/<resource>.validation.ts`: Zod 4 `{ body, query, params }`, reusing `paginationQuerySchema`/`uuidParamSchema`/`uuid` from `common.validation.ts`. Export `z.infer` types. Add the response schema with `.meta({ id: '<Resource>' })`.

## Step 4 — Service

`src/modules/<resource>/<resource>.service.ts`. Only this file imports `prisma` (`../config/database.js`) for the resource; Prisma types from `../generated/prisma/client.js`. Pre-check any referenced foreign key's existence (mirror `assertReferencesExist` in `user.service.ts`), throw `new ServiceError(HTTP_STATUS.X, ErrorCode.X)` — no English strings. Wrap `update`/`delete` and translate `P2025` via `isPrismaNotFoundError`. Convert `Decimal` fields via `decimalToNumber()`. Use an explicit `select` if any field shouldn't reach every response.

## Step 5 — Controller

`src/modules/<resource>/<resource>.controller.ts`. Thin, plain exported async functions per the template: `try { ...one service call...; sendResponse.ok|created|paginated(res, data, messages.X); } catch (error) { sendResponse.error(res, error); }` — never build the JSON body by hand.

## Step 6 — Routes

`src/modules/<resource>/<resource>.routes.ts`. `authenticate` → `authorize(...)`/`requirePermission(PERMISSIONS.X)` → `validate(...)` ordering. `registry.registerPath({...})` above every router line, same Zod schemas (use the `swagger-sync` skill). Register in `src/routes/v1/index.ts` (and re-mount in `v2/index.ts`); add to `ROUTERS` in `tests/integration/openapi.test.ts`.

## Step 7 — Tests

`tests/integration/<resource>.test.ts`, following `department.test.ts`: `node:test` + `supertest` + `loginAs()` (`tests/helpers/auth.ts`). Cover the happy path, role rejections, and every `ErrorCode` branch.

## Step 8 — Env

If the feature needs new config: add to `.env.example`, `.env.test.example`, the Zod schema in `src/config/env.ts`, **and** (if required with no default) `.github/workflows/ci.yml`'s `env:` block, or CI breaks. Non-secret fixed values go in `src/common/constants/app.constants.ts`.

## Verification

After all steps: `pnpm typecheck`, `pnpm lint`, `pnpm test` (after `docker compose --profile test up -d` + `pnpm test:migrate`), `node .claude/skills/swagger-sync/scripts/verify_swagger.js`. Report results.

## Hard rules

- One step at a time. Don't batch.
- Never invent a new folder or pattern. Match the existing resources.
- Never edit a Prisma migration after running it. Re-migrate if needed.
- Never introduce a repository/contract/DI abstraction over Prisma.
- Relative imports end in `.js`, type-only imports use `import type`; `logger.info('message', { meta })`, never `console.*`.
- Never commit without running the verification suite.

Start with Step 1 for: $ARGUMENTS
