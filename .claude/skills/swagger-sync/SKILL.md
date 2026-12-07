---
name: swagger-sync
description: Keeps this Express monolith's Swagger/OpenAPI docs in lockstep with the actual API code. Use this any time a task adds, changes, removes, or renames a route/endpoint/controller in this repo — e.g. "add a POST /orders endpoint", "build an API for password reset", "add pagination to GET /users", "delete the old /legacy/report route" — even when the request never mentions Swagger, OpenAPI, or docs. Documenting the endpoint is part of finishing the task, not a separate step someone has to ask for. Also use this skill when asked to audit, backfill, or fix missing/outdated Swagger docs for existing endpoints.
---

# Swagger Sync

## Why this matters

In a monolith, the OpenAPI document is the one source of truth other teams (frontend, QA, partner integrations, other backend squads) rely on without reading your code. The moment a route exists but isn't in the document, that source of truth is quietly wrong. Treat "add/change an endpoint" and "register that endpoint in OpenAPI" as one task with two parts — the second part doesn't need its own prompt to happen.

## Precedence

- When invoked from `add-crud-module`, that skill owns step order, file layout and patterns; this skill only documents the operations it created, in the project's existing doc style, and adds no new files or mechanisms beyond what the project already uses for docs.
- `security-coverage` wins on security points. Which operations are protected and how is decided by `auth-rbac`; this skill only records that decision in the docs.
- Do not duplicate other skills' rules here: validation shapes come from `input-validation`, error codes from `error-handling`.

## When this applies

- You just wrote, edited, or deleted a `router.<verb>(...)` line or the controller/validation behind it.
- You were asked to add an API, add a route, change a request/response shape, add a query param, change auth requirements, or remove/deprecate an endpoint.
- You were asked to audit the API surface against the docs, or to "add missing swagger docs."

If you only touched business logic inside a service with no change to the route's method, path, parameters, or response shape, there's nothing to update here.

## How docs work in this repo (contract-first)

There are **no JSDoc `@openapi`/`@swagger` comments and no `swagger-jsdoc`** — don't add any. Docs are built with `@asteasolutions/zod-to-openapi`:

- `src/common/utils/openapi.ts` — the shared `registry` plus helpers: `successResponse(desc, dataSchema?)`, `paginatedResponse(desc, itemSchema, extraMeta?)`, `errorResponse(desc)`, `jsonBody(schema)`, `bearerAuth`. The helpers already wrap `data` in the real envelope (`{ success, statusCode, message, data, meta? }` / `{ success: false, statusCode, code, message, errors?, requestId? }`) — never hand-write the envelope.
- Each `src/modules/*/*.routes.ts` file calls `registry.registerPath({...})` **directly above** its router line, using the **same Zod schemas** from `src/validations/` that `validate(...)` uses.
- Response schemas live in the validation file next to the request schemas, named with `.meta({ id: 'Name' })` so they become reusable `components.schemas` (see `departmentSchema` in `department.validation.ts`).
- `src/config/swagger.ts#buildOpenApiDocument` turns the registry into the document; `src/app.ts` serves it at `/docs` (UI) and `/docs/openapi.json` when `ENABLE_DOCS` is on (default: on outside production).

## Step 1 — Work out the endpoint's real, full path

The `path` you register is a plain string — the registry has no idea how the router is mounted. Trace the mount: `src/app.ts` (`/api`, `/health`) → `src/routes/index.ts` (`/v1`, `/v2`) → `src/routes/v1/index.ts` (`/departments`, ...). `router.get('/:id/stats')` in `v1/department.routes.ts` is registered as `/api/v1/departments/{id}/stats` — OpenAPI `{param}`, not Express `:param`. v2 re-mounts the v1 routers unchanged; register those once, under `/api/v1`.

## Step 2 — Match the existing style

Open `src/modules/department/department.routes.ts` (the template) or the closest sibling and mirror:

- **Tags** — reuse the file's `const tags = [...]`; only a genuinely new resource gets a new tag.
- **Auth** — routes behind `authenticate` declare `security: bearerAuth`; public ones (register/login/refresh, health) don't.
- **Request** — `request: { params: uuidParamSchema, query: listXQuerySchema.query, body: jsonBody(createXSchema.body) }`, the exact objects passed to `validate(...)`.
- **Responses** — `successResponse(...)` for 200/201/202, `paginatedResponse(...)` for lists, `errorResponse(...)` for every error status the route can actually return (400 validation, 401, 403 role/permission, 404, 409 conflict).
- **Schema reuse** — reference an existing `.meta({ id })` schema instead of redefining a shape inline.

## Step 3 — Write the registration

```ts
registry.registerPath({
  method: 'patch',
  path: '/api/v1/orders/{id}',
  tags,
  summary: "Update an order's status",
  security: bearerAuth,
  request: { params: uuidParamSchema, body: jsonBody(updateOrderSchema.body) },
  responses: {
    200: successResponse('Order updated', z.object({ order: orderSchema })),
    400: errorResponse('Validation error'),
    404: errorResponse('Order not found'),
  },
});
router.patch(
  '/:id',
  requirePermission(PERMISSIONS.ORDERS_WRITE),
  validate({ params: uuidParamSchema, body: updateOrderSchema.body }),
  orderController.update,
);
```

Base `data` on what the controller actually passes to `sendResponse.*` (e.g. `{ department }`, not a bare object). If a registration already exists for this method + path, edit it — don't add a second one. When removing a route, remove its registration too. **New route file?** Add it to the `ROUTERS` map in `tests/integration/openapi.test.ts`, or the "documents every route" test won't cover it.

## Step 4 — Verify, don't just hope

```bash
node .claude/skills/swagger-sync/scripts/verify_swagger.js
node .claude/skills/swagger-sync/scripts/verify_swagger.js --path "/api/v1/orders/{id}" --method patch
```

A static check (no DB/Redis/env needed): it follows the `.use(...)` mounts from `src/app.ts` to compute each route file's prefix, then confirms every `router.<verb>('<path>'` in a file has a matching `registerPath` in the **same file**, and no `registerPath` exists without a router line. Exits 1 with a `file:line` list on mismatch. The runtime counterpart is `tests/integration/openapi.test.ts` (part of `pnpm test`) and `pnpm typecheck` catches wrong schema references. Don't call the task done until both the script and the test pass.

## Step 5 — Say what you did

> Registered `PATCH /api/v1/orders/{id}` (tag: Orders, bearerAuth, body `updateOrderSchema.body`, 200 → `Order`). verify_swagger.js passes.

If you deliberately left something undocumented, say so explicitly.

## Handling multiple endpoints / auditing

For a whole resource, do Steps 1–3 per route but survey style once and use one tag. For an audit/backfill, run the script with no flags — its mismatch list is the gap list. If it's larger than ~5 routes, share it before diving in.

## What not to do

- Don't add JSDoc `@openapi` blocks or reintroduce `swagger-jsdoc`.
- Don't write a second, hand-made Zod schema for the docs — reuse the one `validate()` uses, so docs can't drift.
- Don't invent fields, examples, or enum values that aren't in the real validation/service code.
- Don't report the task as done if `verify_swagger.js` or the openapi test fails.
