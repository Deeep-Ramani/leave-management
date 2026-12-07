---
name: prisma-flow
description: Use when editing prisma/schema.prisma, running Prisma migrations, or adding a new entity to the database. Walks through schema → migrate → validation → service → controller → routes, in that order — this boilerplate has no repository/contract abstraction layer, so the service talks to Prisma directly and that boundary is what must stay disciplined.
---

# Prisma flow

This skill activates when the user is editing the Prisma schema or adding/changing a database entity. **This repo has no repository/contract/DI layer over Prisma**. The service file itself is the data-access layer. That makes discipline at the service boundary — explicit selects, explicit error translation — the thing that actually keeps the storage layer safe, since there's no separate contract enforcing it.

## Precedence

- `add-crud-module` is the orchestrator for new entities. When it runs, its step order, file set and patterns win, and this skill only supplies the Prisma-specific detail for its persistence and business-logic items. The order below matches `add-crud-module` (persistence → contracts → logic → interface → wiring) and is the order for standalone schema changes.
- `security-coverage` wins on anything security related (sensitive columns, raw queries, secrets). This skill states the mechanism used here (`select` / `toSafeUser`) and does not restate the requirement.
- Validation rules belong to `input-validation`, error codes/messages/translation to `error-handling`, route access to `auth-rbac`, API docs to `swagger-sync`. This skill only says where each file lives and which Prisma-specific helper to call.

## The flow (standalone order)

For each new entity (or change to an existing one):

### 1. `prisma/schema.prisma`

- Add/modify the model. IDs: `id String @id @default(uuid()) @db.Uuid`. Timestamps: `createdAt DateTime @default(now()) @map("created_at")`, `updatedAt DateTime @updatedAt @map("updated_at")`. Tables: `@@map("<snake_plural>")`. Fields: `@map("<snake>")` wherever the field name isn't already snake_case-identical.
- Money fields: `Decimal @db.Decimal(14, 2)` (see `Department.budget`, `Project.budget`) — never `Float`.
- Free-form/unstructured data: `Json` (see `metadata`/`settings` fields) — not a pile of nullable columns.
- New domain enums: a real Prisma `enum { ... }` block, `@@map`'d to snake_case, imported from the generated client (`../../generated/prisma/client.js`) by consumers and validated with `z.enum(PrismaEnum)`. **Never** a parallel hand-rolled `as const` union for something that's really a DB-level enum (`RoleName`/`ProjectStatus`/`ProjectPriority` are the existing examples).
- Real foreign keys + `@@index` on every FK column that gets queried/filtered on (see `User.roleId`/`User.departmentId`, `Project`'s `@@index([departmentId, status])`).
- Case-insensitive unique text (emails): `@db.Citext` like `User.email`.
- Prisma 7 layout: the `generator client { provider = "prisma-client", output = "../src/generated/prisma" }` block and the datasource **provider** live in `schema.prisma`; the connection **url** lives in `prisma.config.ts` (not in the schema). Don't add `url = env(...)` back to the schema.

### 2. Migration

- `pnpm prisma:migrate --name <change>` (runs `prisma migrate dev`) — generates `prisma/migrations/<timestamp>_<change>/migration.sql` and applies it locally.
- **Never** edit a migration file after it's been applied. If the schema is wrong, write a new migration.
- Production and CI apply migrations with `pnpm prisma:migrate:deploy` (`prisma migrate deploy`) — in Docker that's the one-off `migrate` image target (`Dockerfile`'s `migrate` stage, the `migrate` service in `docker-compose.yml` that `api` waits for), and in CI the "Apply migrations" step of `.github/workflows/ci.yml`. Don't rely on `migrate dev` outside local development.
- After schema changes, regenerate the client: `pnpm prisma:generate` (writes to `src/generated/prisma`, which is git-ignored). There is **no** `postinstall: prisma generate` — the `Dockerfile` and CI call it explicitly, and locally you must run it yourself after `pnpm install`/schema edits.
  - If a fresh `pnpm typecheck` right after a schema change produces a wall of nonsensical errors about fields that don't exist in this schema, that's very likely a stale or shadowed Prisma client, not a real type error — run `pnpm prisma:generate` first and re-check before debugging further.

### 3. Validation — `src/modules/<entity>/<entity>.validation.ts`

- Follow `input-validation` for every rule. Here it lives in this file, exported as `{ body?, query?, params? }` and consumed by the `validate(...)` middleware (`src/common/middlewares/validate.middleware.ts`).
- Prisma-specific: enums are `z.enum(PrismaEnum)` (not `nativeEnum`) from the generated client.
- The response schema is also defined here; its shape and `.meta({ id })` naming are owned by `swagger-sync`.

### 4. Service — `src/modules/<entity>/<entity>.service.ts`

This is the ONLY file that imports `prisma` (from `src/config/database.js`) for this entity — there is no adapter/repository to put it behind.

- **Selects, not trust.** Prisma has no field-level `select: false`, so any full-row fetch returns every column, including ones that shouldn't reach a response. Either query with an explicit `select` (see `SAFE_USER_SELECT` in `user.service.ts`) so the sensitive column is never even fetched, or fetch the full row (when you need `password` for a comparison, e.g. login) and strip it once via a helper before it leaves the service (see `toSafeUser()`, `src/common/utils/sanitize-user.ts`).
- **Existence/uniqueness pre-checks before writes.** Before creating/updating a row with a client-supplied foreign key (`roleId`, `departmentId`, `ownerId`, ...), check the referenced row exists (mirror `assertReferencesExist` in `user.service.ts`) and raise the failure per `error-handling`.
- **Prisma throws on missing rows.** `update`/`delete` on a nonexistent row throws `PrismaClientKnownRequestError` with code `P2025` instead of returning `null`. Wrap every such call:
  ```ts
  try {
    return await prisma.<model>.update({ where: { id }, data, select: ... });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.<ENTITY>_NOT_FOUND);
    }
    throw err;
  }
  ```
  `isPrismaNotFoundError` and `decimalToNumber` live in `src/common/utils/prisma-errors.ts`. Codes, messages and the safety-net translation (`src/common/utils/resolve-error.ts`) are governed by `error-handling`.
- **Decimal fields.** `Prisma.Decimal` serializes to a string via `JSON.stringify` unless converted — call `decimalToNumber()` (`src/common/utils/prisma-errors.ts`) before a `Decimal` field leaves the service.
- Keep the service thin per operation — compose multiple Prisma calls here if needed (see `Promise.all([findMany, count])` in `listUsers`), but push nothing here that's really controller (HTTP-shape) or route (auth/validation) concern.

### 5. Controller — `src/modules/<entity>/<entity>.controller.ts`

Thin, plain exported async functions following the template comment in `department.controller.ts`: body wrapped in `try { ... sendResponse.ok/created/paginated(res, data, messages.X) } catch (error) { sendResponse.error(res, error) }`. No Prisma import, no business logic.

### 6. Routes — `src/modules/<entity>/<entity>.routes.ts`

Check order and permission choice follow `auth-rbac`; documentation follows `swagger-sync`. Register the router in `src/routes/v1/index.ts`.

## Consumer side

Controllers/services never construct a Prisma client of their own — always import the shared instance:

```ts
import { prisma } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js'; // types/enums — never '@prisma/client'
```

(`src/config/database.ts` builds that client with the `@prisma/adapter-pg` driver adapter. ESM: relative imports end in `.js`; type-only imports use `import type`.)

## Quick verification

After the flow:

- `pnpm prisma:generate` — client regenerates without error.
- `pnpm typecheck` — the service's Prisma calls type-check against the generated client.
- Run these once for the whole task when `add-crud-module` is orchestrating. `pnpm test` (needs `docker compose --profile test up -d` — Postgres :5434 — and `pnpm test:migrate` after a new migration) — integration tests under `tests/integration/` exercise the real HTTP surface end-to-end; add one for the new entity following `tests/integration/department.test.ts`.
- `pnpm seed` if the entity needs seed data to be usable end-to-end (e.g. roles must exist before `register` works — see `DEFAULT_ROLE_NOT_CONFIGURED` in `auth.service.ts`).

## Hard rules

- Never introduce a repository/contract/DI abstraction over Prisma — this boilerplate deliberately omits one. Keep `prisma.<model>` calls directly inside the service file.
- Contracts don't exist here to enforce anything — the service function signatures (typed via `z.infer` validation types in, plain returned objects out) are the boundary; keep them honest.
- New domain enums use a real Prisma `enum`, imported from `src/generated/prisma/client.js` — never `@prisma/client`, never a hand-rolled parallel union.
- Never edit a migration after `prisma migrate dev` has applied it — write a new one.
- Never use `prisma migrate dev` in production — production and CI use `prisma migrate deploy`.
- Sensitive columns are kept out of responses by an explicit `select` or the sanitizing helper above; the requirement itself is owned by `security-coverage`.

## Reference

`src/modules/user/user.service.ts` + `src/modules/auth/auth.service.ts` (full select/strip/error-translation pattern), `src/modules/department/department.service.ts` / `project.service.ts` (simpler single-entity examples), `src/common/utils/prisma-errors.ts`, `src/common/utils/sanitize-user.ts`, `src/common/utils/service-error.ts`, `src/config/database.ts` (shared Prisma client), `prisma/schema.prisma`, `prisma.config.ts`.
