---
name: auth-rbac
description: Use when adding or changing who may access what — authentication, roles, permissions, ownership rules, protecting a new endpoint/operation, or requests like "only admins can delete", "add a manager role", "add a permission for reports", "make this route public", "users should only see their own data". Finds the project's existing identity and permission model and extends it consistently.
---

# Authentication and authorization

## Goal

Every entry point has an explicit, enforced access decision. Callers are identified (authentication), and what they may do is checked against a permission model (authorization) at the boundary and, where needed, per resource. This skill defines **what** must be true. The project's existing model decides **how**.

Do not write code until Phase 1 and Phase 2 are done.

## Precedence

- `security-coverage` is the authority on security requirements. If this skill conflicts with it, follow `security-coverage`. Do not restate its rules here (secrets, leakage, transport, rate limits, uploads); apply them.
- When invoked from `add-crud-module`, that skill owns structure, step order, file layout and patterns. This skill only decides **who may do what** and **how that is enforced** for the operations it creates, using the project's existing enforcement point. It must not add files, layers or patterns of its own.
- This skill owns access decisions only. It does not own validation (`input-validation`), error shapes (`error-handling`) or API docs (`swagger-sync` / `graphql-schema-sync`); use those skills for those parts.

## Phase 1 — Discover (read-only)

Find and note:

- **Stack:** language, framework, and the commands for typecheck, lint and test.
- **Identity mechanism:** how callers prove who they are (session, token, key, none), where identity is established, and how the caller's identity is made available to later code.
- **Permission model:** roles, permissions, groups, ownership, attribute or tenant rules, and where each is defined (constants, enums, tables, config) and stored.
- **Enforcement points:** how checks are attached to an entry point (middleware, guard, decorator, interceptor, resolver rule), and the established **order** of checks relative to validation and business logic.
- **Reference example:** an existing protected operation of each kind (public, authenticated, role or permission protected, owner-only), plus its tests.
- **Seeds and docs:** where roles or permissions are seeded or migrated, and where API docs describe security.
- **Project rules:** docs and agent instructions about security and access.

## Phase 2 — Decide

Write down, for each affected entry point: who may call it (anonymous, any authenticated user, specific roles or permissions, owner only) and why. If this is not clear from the request, ask the user. Do not guess access rules. Choose the project's existing enforcement point and permission style, and extend the existing model rather than replace it.

## Phase 3 — Implement

1. **Explicit decision per entry point:** every new or changed operation is marked public or protected on purpose. The default is deny.
2. **Authentication before authorization,** and authorization before business logic, in the project's established order relative to validation.
3. **Enforced at the boundary** (middleware, guard or equivalent), not scattered through business logic. Add a resource-level check inside the business logic where a role is not enough, for example a user may only change their own records, or records within their own tenant.
4. **Never trust the client for access decisions:** roles, ownership and tenant come from the verified identity or from stored data, never from request fields, headers or hidden form values. Incoming fields that would grant privilege (role, owner, admin flag) are rejected or ignored.
5. **New roles or permissions** are added everywhere the project keeps them: definitions, seed or migration data, any mapping of role to permission, API docs, and tests. A permission that exists in only some of those places is a bug.
6. **Correct failure semantics:** unauthenticated and forbidden are distinct outcomes. Where the project hides the existence of resources a caller may not see, return the same response as not found. Follow the `error-handling` skill if it is present.
7. **List and search operations** return only what the caller may see. Filtering must happen in the query, not after fetching everything.
8. **Privilege changes** (assigning roles, changing ownership, disabling users) are restricted to callers who hold that privilege, and cannot be used to escalate beyond the caller's own level.
9. **Credentials and tokens:** if you touch them, follow the project's existing handling for hashing, expiry, rotation and revocation, and the secret-handling rules in `security-coverage`.
10. **Documentation:** record the access requirement of each operation through the project's doc-sync skill (`swagger-sync` / `graphql-schema-sync`), not by hand-writing doc structure here.

## Phase 4 — Verify

- Add tests in the project's style for each protected operation: no credentials, invalid or expired credentials, authenticated with the wrong role or permission, authorized, and (where relevant) another user's resource.
- Run the project's typecheck, lint and test commands found in Phase 1, unless an orchestrating skill (`add-crud-module`) runs them once for the whole task. Report what ran and the result. If something could not be run, say so.

## Hard rules

- Extend the existing model. Do not introduce a second access-control mechanism.
- Never leave a new entry point without an explicit access decision, and never loosen an existing check to make a test or feature pass.
- Do not invent access rules. Ask when they are unclear.
- Report any pre-existing access gap you notice instead of silently fixing or ignoring it. Broader security audits belong to `security-coverage`.
