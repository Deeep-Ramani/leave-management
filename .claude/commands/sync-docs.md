---
description: Verify README.md and docs/ are in sync with the code
argument-hint: [optional area to scope the check]
---

You are auditing this repo's documentation for drift. The anchor docs are `README.md` (getting started) and the pages in `docs/` (reference). They must stay honest about what the code actually does.

## What to check

### A. README.md ↔ code

- Every folder the README mentions (`src/...`, `integrations/{s3,redis,bullmq}/`, `prisma/`, `tests/...`) exists and matches the description.
- Every `package.json` script the README documents exists, and no script exists that the README leaves out.
- Every env var the README documents matches `.env.example` and the Zod schema in `src/config/env.ts` (same names, same defaults, same required/optional).
- The stack named in the README matches `package.json` (grep each library; do not trust the doc): Argon2id, winston, Prisma, zod, Express, Node version in `engines`.
- API routes listed match what is mounted in `src/routes/v1/index.ts` and `v2` (`node .claude/skills/swagger-sync/scripts/verify_swagger.js` prints the list).
- Response envelope and error codes match `src/common/utils/send-response.ts`, `service-error.ts`, `resolve-error.ts`, `src/common/enums/error-code.enum.ts`.

### B. docs/ ↔ code

- File paths cited in `docs/*.md` still exist.
- The architecture described (`Controller → Service → Prisma Client → PostgreSQL`, no repository layer) still holds.

### C. Skills, agents and commands

- Files and helpers cited in `.claude/skills/*/SKILL.md`, `.claude/agents/*.md` and `.claude/commands/*.md` (for example `department.controller.ts`, `sendResponse`, `ServiceError`, `registerPath`) still exist and still look like the pattern described.

## How to run it

Read `README.md`, `docs/`, `package.json`, `src/config/env.ts`, `.env.example` and `src/routes/v1/index.ts`, then walk the checks above. If `$ARGUMENTS` names an area (for example `env`, `routes`, `docker`), scope the check to that area.

## Output

Group findings into:

- **Drift**: docs and code disagree.
- **Stale**: a doc references something that no longer exists.
- **Coverage gap**: a pattern exists in code but is not documented.

Report only. Do not edit unless asked.
