---
name: add-crud-module
description: Use when the user asks to add a new entity/resource/feature with create, read, list, update and delete behavior — e.g. "add a Task entity", "build CRUD for orders", "I need an API for products", "scaffold a new module". Inspects the existing codebase first, then builds the full vertical slice (contract, persistence, business logic, interface, access rules, errors, docs, tests) in the project's own style instead of imposing a predefined structure.
---

# Add a CRUD module

## Goal

A new entity that supports create, read-one, list, update and delete end to end, and that looks like it was written by the same team that wrote the rest of the project. This skill defines **what** must exist. **How** it is built comes from the codebase you are working in.

Do not write code until Phase 1 and Phase 2 are done.

## Precedence (read first)

When this skill runs, it is the **orchestrator** for the whole task. Other skills are consulted for the detail of one slice each; they do not change the structure, order, file set or patterns decided here.

1. **`security-coverage`** wins on any security requirement (access, secrets, leakage, transport, uploads). If it conflicts with this skill, follow `security-coverage` and tell the user.
2. **`add-crud-module` (this skill)** wins on structure, step order, file layout, naming and which patterns the generated code uses. Where `auth-rbac`, `error-handling`, `input-validation`, `prisma-flow`, `swagger-sync` or `graphql-schema-sync` give a different order, layout or pattern, follow this skill.
3. The slice skills own only the **how** of their slice: `input-validation` (item 2 below), `prisma-flow` (item 1), `error-handling` (item 6), `auth-rbac` (item 7), `swagger-sync` / `graphql-schema-sync` (item 10).

Do not restate a slice skill's rules here, and do not re-run discovery or verification inside each slice skill: Phases 1, 2 and 4 of this skill cover the whole task once.

## Phase 1 — Discover (read-only)

Find and note:

- **Stack:** language, framework, libraries, package manager, and the project's commands for build, typecheck, lint and test (from manifests, scripts, CI config).
- **Layout and architecture:** how features are organized (by layer, by module, by feature), where each concern lives, how modules are registered with the app.
- **Reference example:** the existing entity whose implementation is closest to what you are about to build. Locate it by searching for how other entities are created, listed and updated. Read it end to end, including its tests, docs registration and seed data.
- **Conventions:** naming, file layout, imports, comments, identifier format, timestamps, soft vs hard delete, pagination and sorting style, response and error shapes.
- **Project rules:** README, contributor docs, agent instructions, lint config, and any sibling skills or commands that already cover part of this work.

## Phase 2 — Decide

Write a short summary for yourself (and for the user if anything is ambiguous): the entity's fields and relationships, the reference example you will mirror, and the list of files you expect to add or change. Reuse existing utilities, base types and shared primitives. Add a dependency only if nothing existing fits.

Ask the user only when a choice is theirs to make and cannot be inferred: entity fields, relationships, who may do what, delete semantics.

## Phase 3 — Implement

Do these **in this order**. Each item is delivered in whatever form the project uses; the named skill, if present, supplies the detail for that item only.

1. **Persistence definition**: fields, types, relationships, uniqueness, defaults, timestamps, and indexes on fields that are queried or filtered. Apply the schema change or migration the way the project does it (stack flow skill, e.g. `prisma-flow`). Never edit a change that has already been applied.
2. **Input contracts** for create, update, read-one and list, with required, optional and unknown-field handling decided on purpose. Detail: `input-validation`.
3. **Business logic** separate from transport and storage wherever the project separates them (and not separated where the project does not, e.g. a service that calls the ORM directly). It owns existence and uniqueness checks, reference checks for related records, and any rule beyond plain storage.
4. **The five operations**, exposed through the project's existing interface style.
5. **List behavior:** pagination, plus sort and filter if comparable lists already support them, with a stable ordering.
6. **Failure cases:** not found, conflict, invalid reference, invalid input. Detail: `error-handling`.
7. **Access rules** per operation, matching the project's model. Detail: `auth-rbac`, bounded by `security-coverage`.
8. **Safe output:** sensitive or internal fields are never returned. Choose what is returned explicitly rather than stripping afterwards by accident. (Mechanism comes from the stack flow skill; the requirement comes from `security-coverage`.)
9. **Wiring:** register the module wherever the project requires (router, schema, module list, dependency container, index files).
10. **Documentation** of the new operations if the project has generated or hand-written API docs. Use the project's doc-sync skill or command if one exists (`swagger-sync`, `graphql-schema-sync`).
11. **Seed or fixture data** if the project uses it and the entity needs it to be usable.
12. **Tests** for every operation, the main failure paths, access rules and list behavior, in the project's test style.

## Phase 4 — Verify

- Run the project's typecheck, lint and test commands found in Phase 1. Start any services the tests need.
- Exercise the new operations at least once through the real interface if you can run the app.
- Report exactly what you ran and the result. If something could not be run, say so.

## Hard rules

- Mirror the existing structure. Do not introduce a new layer, pattern or dependency the project does not already use unless there is a strong reason, and state that reason.
- Stay in scope: do not refactor unrelated code.
- Never assume a sibling skill exists. Use one if it is there. Otherwise cover the same outcome yourself.
- A sibling skill never overrides this skill's order, layout or patterns (see Precedence). Only `security-coverage` can.
- Never expose sensitive data, and never leave a new operation without an explicit access decision.
- Do not hard-code values that the project keeps in config or constants.
- If an existing convention looks wrong or insecure, follow it for consistency, and flag it to the user separately.
