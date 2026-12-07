# How it works

A short tour of the main ideas. Read this after the quick start in the [README](../README.md).

## Layers

Every feature follows the same path:

```
Route → Controller → Service → Prisma Client → PostgreSQL
```

- **Route** (`*.routes.ts`): the URL, the middleware (login, role check, validation) and the Swagger docs.
- **Controller** (`*.controller.ts`): reads the request, calls the service, sends the response. No business logic.
- **Service** (`*.service.ts`): the business rules. Talks to Prisma directly. There is no repository layer on purpose.
- **Validation** (`*.validation.ts`): Zod schemas. The same schemas feed the Swagger docs.

## What happens to a request

1. A request id is created and logged (`request-context.middleware.ts`).
2. Helmet (security headers) and CORS run.
3. `/health` is answered here, before the rate limiter, so probes are never blocked.
4. The global rate limiter runs.
5. The JSON body is parsed (1 MB limit).
6. The route runs `authenticate`, then `authorize` / `requirePermission`, then `validate`, then the controller.
7. Anything that fails goes to the error handler, which returns one response shape.

## Response shape

```json
{ "success": true, "statusCode": 200, "message": "...", "data": {}, "meta": {} }
{ "success": false, "statusCode": 404, "code": "USER_NOT_FOUND", "message": "..." }
```

Clients should read `code`, not `message`. All codes are in `src/common/enums/error-code.enum.ts`. All responses are built in `src/common/utils/send-response.ts`.

## Login and sessions

- **Access token**: a JWT that lives 15 minutes. Send it as `Authorization: Bearer <token>`.
- **Refresh token**: a random string. Only its SHA-256 hash is stored in the database. Each use replaces it with a new one. If an old one is used again, the whole login session is revoked.
- **Every request** re-checks the user in the database, so deactivating a user or changing a role works immediately.
- `SINGLE_DEVICE_LOGIN=true` signs out all other devices when someone logs in.
- Passwords are hashed with Argon2id.

## Roles and permissions

Three roles are seeded: `admin`, `manager`, `employee`. Each role has a list of permission strings such as `departments:write`. Routes use:

```ts
router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  requirePermission(PERMISSIONS.DEPARTMENTS_DELETE),
  controller.remove,
);
```

Permission names live in `src/common/constants/permissions.ts`. Role defaults live in `src/modules/role/role.seeder.ts`.

| Resource    | Read               | Write          | Delete                       |
| ----------- | ------------------ | -------------- | ---------------------------- |
| Departments | any logged-in user | admin, manager | admin                        |
| Projects    | any logged-in user | admin, manager | admin                        |
| Roles       | any logged-in user | admin          | admin                        |
| Users       | admin, manager     | admin          | admin (not your own account) |

## Data model

Defined in `prisma/schema.prisma`: `User`, `Role`, `Department`, `Project` and `RefreshToken`. Money values use `Decimal(14,2)` and are converted to numbers before they leave the service layer.

## API versions

Everything is under `/api/v1`. `/api/v2` re-uses the v1 routers and only changes what differs (see `department.routes.v2.ts`). `/health` has no version.

## Background jobs, files and rate limits

Each has a default that needs nothing extra, and an optional upgrade:

| Need                | Default (no setup)                  | Optional upgrade                |
| ------------------- | ----------------------------------- | ------------------------------- |
| Background jobs     | `QUEUE_DRIVER=inprocess`            | `bullmq` (needs Redis)          |
| Rate-limit counters | `RATE_LIMIT_STORE=memory`           | `redis` (shared across servers) |
| File storage        | `STORAGE_DRIVER=local` (`uploads/`) | `s3` (AWS S3, MinIO, R2)        |

The in-process queue loses jobs on restart and runs on one server only. The upgrades live in [`integrations/`](../integrations), each with its own README.
