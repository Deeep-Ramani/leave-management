---
name: input-validation
description: Use when adding or changing validation of external input — request bodies, query/path parameters, headers, uploaded files, config/environment values, messages from other systems — or when the user says "validate this", "add validation", "reject bad input", "sanitize", or "why did invalid data get through". Finds the validation approach the project already uses and extends it consistently.
---

# Input validation

## Goal

Everything that crosses a trust boundary is checked **before** business logic runs, using one reusable definition per input shape, and invalid input produces a clear, safe, consistent error. This skill defines **what** must be true. The project's existing tools decide **how**.

Do not write code until Phase 1 and Phase 2 are done.

## Precedence

- `security-coverage` wins on injection surface, mass assignment, upload limits and what may be echoed. This skill applies those rules to input definitions and does not restate them.
- When invoked from `add-crud-module`, that skill owns structure, step order and file layout. This skill only defines the input contracts for the operations it creates, in the project's existing mechanism. It adds no new files, layers, libraries or approach.
- This skill is the single owner of validation rules (shared primitives, unknown fields, coercion, enums, type inference). Stack skills (e.g. `prisma-flow`) only say where the validation file lives.

## Phase 1 — Discover (read-only)

Find and note:

- **Stack:** language, framework, and the validation mechanism already in use (a schema library, decorators, annotations, hand-written checks, framework built-ins). Check manifests and imports.
- **Where validation runs:** the boundary layer (middleware, interceptor, guard, resolver argument handling, handler wrapper) and how a definition is attached to an entry point.
- **Reference example:** an existing entry point with full validation, plus its tests. Read how it defines body, query and path inputs.
- **Shared primitives:** reusable definitions for identifiers, emails, passwords, pagination, dates, enums. Reuse them. Never redefine them.
- **Conventions:** naming, file location, how static types relate to the definitions, the stance on unknown fields, how errors are formatted, how messages are produced.
- **Project rules:** docs and agent instructions that state validation requirements.

## Phase 2 — Decide

Pick the mechanism the project already uses. If it has several, use the one nearest to the code you are touching. Only if there is no precedent, choose the simplest idiomatic option for the stack and tell the user. List the inputs to be validated and the shared primitives you will reuse.

## Phase 3 — Implement

For each input source involved (body, query, path, headers, files, config), make sure that:

1. **Every field is defined:** type, required or optional, format, allowed values, minimum and maximum (length, size, range, array count). Nothing is accepted just because nothing forbids it.
2. **Definitions are written once** and reused, and the same definition drives static types where the stack allows it, so there is one source of truth.
3. **Unknown or extra fields** are handled on purpose (rejected or stripped), following the project's policy. Mass-assignment of fields the client should not control (role, owner, internal flags) is impossible.
4. **Coercion is explicit:** strings to numbers, booleans, dates and ids happen in the definition, with bounds, and invalid values fail rather than silently become defaults.
5. **Enumerated values** come from the project's single source for that enum, never a copy.
6. **Cross-field rules** (one field required if another is set, end after start, mutually exclusive options) are expressed in the definition.
7. **Updates** allow partial input only where intended, and still reject an empty update if the project does.
8. **Files and uploads:** limit size and count, check type by content where possible, and never trust the client-supplied name or media type.
9. **Failure output** uses the project's standard error format, with field-level detail a client can act on, and leaks nothing internal. Follow the `error-handling` skill if it is present.
10. **The validated, typed result** is what downstream code consumes, not the raw input.
11. **Documentation metadata:** if API docs are generated from the definitions, add the metadata the doc-sync skill (`swagger-sync`) asks for; that skill owns the doc structure.

## Phase 4 — Verify

- Add tests in the project's style: a valid case, each class of invalid case (missing, wrong type, wrong format, out of range, too long, not in the allowed set), boundary values, unknown fields, and the cross-field rules.
- Run the project's typecheck, lint and test commands found in Phase 1, unless an orchestrating skill (`add-crud-module`) runs them once for the whole task. Report what ran and the result. If something could not be run, say so.

## Hard rules

- Validate at the boundary, not deep inside business logic, and never rely on client-side validation.
- Reuse shared primitives and the existing mechanism. Do not add a second validation approach or a new dependency without a strong reason.
- Never weaken or remove an existing check to make a test pass.
- Validation does not replace authorization or output encoding or escaping, and it does not remove the need for safe database access.
