---
description: Root-cause-first debugging — analyse, RCA, propose, apply, verify
argument-hint: <issue description>
---

You are running a structured debug workflow. **Do not propose a fix before completing RCA.** Walk these phases in order, pause after each, and ask for confirmation before moving on.

## Phase 1 — Analyse

Restate the problem in one sentence. List the symptoms with exact reproduction steps, expected vs. observed behavior, and any error messages / stack traces. Identify which layer owns the symptom (route/middleware, controller, service, Prisma/database, validation, auth, job processor, or the optional Redis/BullMQ worker). If there's a `requestId` (response header `x-request-id`, or `requestId` in a 5xx body), note it — it finds the matching lines in `logs/app-*.log` / `logs/error-*.log`. **Do not read any code yet.**

## Phase 2 — Understand

Read the relevant files. State, in 2–3 sentences, how the affected code is _supposed_ to work. Cite `path:line` for every claim. If the conversation lacks enough context, run `git log -10 --oneline -- <path>` to see recent changes. **Do not propose a fix yet.**

## Phase 3 — Root-cause analysis

Identify the root cause. Distinguish _root cause_ (the source-of-truth defect) from _symptom_ and from _contributing factor_. Cite the exact `path:line` of the defective code. If you can't pinpoint a single root cause, list candidates with confidence levels and what evidence would discriminate. **No fix yet — pause here and confirm with the user.**

## Phase 4 — Proposed solution

Describe the smallest change that fixes the root cause. Include:

- Files to edit (`path:line` ranges).
- Why this change addresses the root cause, not just the symptom.
- Alternatives you considered and why you rejected them.
- Pattern compliance: does it match `README.md` (route → controller → service → Prisma client, no repository layer, `ServiceError` + `HTTP_STATUS` + `ErrorCode` with messages in `src/common/constants/messages.ts`, controller try/catch + `sendResponse.*`, error mapping only in `src/common/utils/resolve-error.ts`)?

Pause for approval.

## Phase 5 — Apply

Make the edits. Stay surgical — do not refactor, rename, or "clean up" adjacent code. Hooks will lint/format automatically.

## Phase 6 — Edge cases

List and verify the edge cases the fix should handle:

- Null / empty / boundary inputs (Zod should already reject most of these — confirm the schema actually covers this case).
- Failure paths: Prisma `P2025`/`P2002`/`P2003` (missing row / duplicate / dangling FK), DB or Redis down, JWT expired/invalid/wrong type, refresh token reused/revoked.
- Concurrency: e.g. the refresh-token rotation transaction and the `tokenVersion` increment in `auth.service.ts`; job retries in `src/jobs/in-process-queue.ts` (or the BullMQ worker, if installed) and the processors `src/jobs/maintenance.processor.ts` and `src/modules/report/report.processor.ts`.
- Auth / role: does the fix maintain the existing `authenticate`/`authorize(...)`/`requirePermission(PERMISSIONS.X)` contract?

Add tests under `tests/unit/<unit>.test.ts` or `tests/integration/<resource>.test.ts` (this repo uses `node:test` + `supertest`, not Jest) for the new branches.

## Phase 7 — Verify

Run `pnpm typecheck`, `pnpm lint`, and `pnpm test` (needs `docker compose --profile test up -d` + `pnpm test:migrate` first). Report the results. If anything regresses, return to Phase 3.

## Hard rules

- One pause per phase — do not batch.
- Never apply a fix without an explicit RCA statement that cites `path:line`.
- Never claim "this should also fix X" without re-running Phase 3 on X.
- Never silence errors (`try/catch` swallow, `as any`, `@ts-ignore`) to make the symptom disappear.

Begin Phase 1 for: $ARGUMENTS
