---
name: error-handling
description: Use when adding, changing or fixing how failures are raised, translated and reported — e.g. "return 404 when it's missing", "throw a conflict if it already exists", "add an error code", "errors are leaking details", "inconsistent error responses", or when a new feature introduces new failure cases. Finds the project's existing error contract and extends it consistently.
---

# Error handling

## Goal

Every failure is raised where it is detected, carries a stable identity, is translated once at the boundary into a consistent response, exposes nothing internal to the caller, and is logged with enough detail to debug. This skill defines **what** must be true. The project's existing mechanisms decide **how**.

Do not write code until Phase 1 and Phase 2 are done.

## Precedence

- `security-coverage` wins on what may be exposed or logged. This skill applies it to error responses and logs and does not restate it.
- When invoked from `add-crud-module`, that skill owns structure, step order and file layout. This skill only defines the failure cases, codes and messages for the operations it creates, using the project's existing error contract. It adds no new files, layers or error mechanism.
- Stack skills (e.g. `prisma-flow`) only say **where** storage errors are caught. The rules for codes, messages and translation live here and are not repeated there.

## Phase 1 — Discover (read-only)

Find and note:

- **Stack:** language, framework, logging approach, and the commands for typecheck, lint and test.
- **The error contract:** the project's error types, error code list, status mapping, central message catalogue (if any), the success and failure response shapes, and the single place where errors become responses (error handler, filter, middleware, wrapper).
- **Translation of low-level errors:** how storage, network and library errors (not found, duplicate, bad reference, malformed id, timeout) become domain errors, and any fallback handler.
- **Reference example:** an existing operation with several failure cases, plus its tests. Read it end to end.
- **Conventions:** naming of codes, where messages live, how errors are logged, whether a correlation or request id is attached.
- **Project rules:** docs and agent instructions about errors, logging and responses.

## Phase 2 — Decide

List the new or changed failure cases (what went wrong, which layer detects it, which caller sees it, expected status or equivalent). Map each to an existing code if one fits, and add a new one only where none does. Reuse the project's error types and message source. Do not invent a parallel mechanism.

## Phase 3 — Implement

1. **Stable identity:** each failure has a machine-readable code, a status or category, and a human message. Follow the project's naming.
2. **Messages come from one central place** when the project has one. No ad-hoc English strings at the throw site. Where the project enforces completeness (every code has a message), satisfy it.
3. **Raise at the point of detection** in the layer that has the knowledge (business rule violated, record missing, reference invalid), with the right category: invalid input, unauthenticated, forbidden, not found, conflict, rate limited, upstream failure, internal.
4. **Translate low-level errors** into domain errors where they occur (for example "record not found" or "duplicate key" from storage). Keep the generic fallback translation as a safety net for races, not as the primary path.
5. **Translate once at the boundary.** Do not format error responses in several places. Callers get the project's standard failure shape.
6. **No leakage:** stack traces, queries, file paths, internal ids, configuration and secrets never reach the caller. Unknown errors become a generic internal-error response.
7. **Log the full detail** server-side with the project's logger, at the right level (expected client errors are not alarms, unexpected ones are), including the request or correlation id if one exists. Do not log secrets or personal data.
8. **No swallowed errors:** no empty catch, no catch-and-continue that hides a failure, no returning success after a failed step. Rethrow what you cannot handle.
9. **Retries and cleanup:** where a failure leaves partial state, roll back or clean up. Only retry operations that are safe to repeat.
10. **Documentation:** if the project documents error responses (API docs, error code table), add the new cases.

## Phase 4 — Verify

- Add tests in the project's style that assert status, code and message for each new failure, and that the response contains no internal detail. Cover a translated low-level error where relevant.
- Run the project's typecheck, lint and test commands found in Phase 1, unless an orchestrating skill (`add-crud-module`) runs them once for the whole task. Report what ran and the result. If something could not be run, say so.

## Hard rules

- Extend the existing error contract. Do not create a second one.
- Never change an existing code, status or message that clients may depend on without telling the user.
- Never expose internals to callers or log secrets (rules owned by `security-coverage`).
- Never use error text as control flow. Branch on codes or types.
- Do not catch broadly just to silence a failure.
