# Using Claude Code with this project

The `.claude/` directory ships a ready-made toolkit for Claude Code: skills, slash commands, subagents and hooks. Open Claude Code in the project root and they are picked up automatically.

## How to use them

| Piece        | Where                                                  | How to use                                                                                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Skills**   | `.claude/skills/<name>/SKILL.md`                       | Just describe the task in plain language. Claude loads the matching skill by itself when your request fits its description, or you can name it explicitly (`use the add-crud-module skill`). Skills define what must be true, then follow the project's existing patterns. |
| **Commands** | `.claude/commands/<name>.md`                           | Type `/<name> [arguments]` in the Claude Code prompt. They are explicit, step-by-step workflows that you trigger on purpose.                                                                                                                                               |
| **Agents**   | `.claude/agents/<name>.md`                             | Specialised subagents with their own tool limits. Claude delegates to them when the task matches, or ask for one by name (`use the reviewer agent`).                                                                                                                       |
| **Hooks**    | `.claude/hooks/*.sh`, wired in `.claude/settings.json` | Run automatically after every Edit/Write; nothing to invoke.                                                                                                                                                                                                               |

## Skills

Use a skill when your request matches the “When to use” column; Claude chooses it from the skill description.

| Skill             | When to use                                                                                                             | What it does                                                                                                                                                                        | Example prompt                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| add-crud-module   | Adding a new entity/resource with create, read, list, update and delete behaviour.                                      | Inspects the codebase first, then builds the whole vertical slice (contract, persistence, business logic, interface, access rules, errors, docs, tests) in the project's own style. | `Add a Task entity with CRUD`                             |
| auth-rbac         | Changing who may access what: roles, permissions, ownership rules, protecting or opening an endpoint.                   | Finds the existing identity and permission model and extends it consistently; defers to security-coverage on security rules.                                                        | `Only admins can delete projects`                         |
| error-handling    | Raising, translating or reporting failures: new error codes, 404/409 cases, leaking details, inconsistent error shapes. | Finds the project's existing error contract and extends it consistently for new failure cases.                                                                                      | `Return a conflict if the department name already exists` |
| input-validation  | Validating external input: bodies, query/path params, headers, uploads, env values.                                     | Finds the validation approach already in use and extends it, so invalid data is rejected at the boundary.                                                                           | `Validate the query params of GET /projects`              |
| prisma-flow       | Editing prisma/schema.prisma, running Prisma migrations, or adding an entity to the database.                           | Walks the change in a fixed order so the layering stays intact (see the skill for the exact order in this repo).                                                                    | `Add a Comment model related to Project`                  |
| security-coverage | A repo-wide security audit or hardening pass (not a review of one diff).                                                | Walks every security-relevant surface of this stack against what is actually implemented and verifies behaviour empirically instead of trusting config names.                       | `Check our security coverage`                             |
| swagger-sync      | Any time a route, endpoint or controller is added, changed, removed or renamed, or Swagger docs are missing or stale.   | Keeps the Swagger/OpenAPI documentation in lockstep with the API code; may be applied even if the request never mentions docs.                                                      | `Add a POST /orders endpoint`                             |

## Slash commands

| Command    | When to use                                  | What it does                                                                                                                                                  | Example                                |
| ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| /commit    | When changes are staged and ready to commit. | Surveys staged changes, drafts a Conventional Commits message and creates the commit.                                                                         | `/commit fix login redirect`           |
| /debug     | Something is broken, failing or unexpected.  | Root-cause-first workflow: analyse, understand, RCA, propose, apply, verify. Pauses after each phase and proposes no fix before RCA.                          | `/debug refresh token returns 500`     |
| /feature   | Starting a new feature module.               | Scaffolds the module by walking this repo's real module checklist, copying the patterns of the existing modules and pausing for confirmation after each step. | `/feature invoice — billing documents` |
| /review    | Before committing or opening a PR.           | Pattern-compliance review of the current branch diff (or the files named) against this repo's conventions. Read-only.                                         | `/review main`                         |
| /sync-docs | After changing code that docs describe.      | Audits the docs for drift against the actual code (scripts, env vars, structure) and reports mismatches.                                                      | `/sync-docs`                           |

## Subagents

| Agent           | When to use                                                 | What it does                                                                                            |
| --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| debugger        | Unexpected behaviour, failing test or "why is X happening". | RCA-first debugger. Read-only: hands back a diagnosis and a proposed change for approval.               |
| feature-builder | "Add a feature / create a module / implement a resource".   | Scaffolds a new feature module end to end, matching the existing modules, with verification at the end. |
| reviewer        | Before commit/PR or on "review my changes".                 | Pattern-compliance reviewer that reports drift against repo conventions. Never edits code.              |

## Hooks

Configured in `.claude/settings.json` as `PostToolUse` hooks on `Edit|Write|MultiEdit`.

| Hook                       | What it does                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| post-edit-docs-reminder.sh | After a source edit that may affect documented structure, reminds Claude to update the docs.   |
| post-edit-format.sh        | Runs `prettier --write` on any edited file Prettier supports.                                  |
| post-edit-lint.sh          | Runs `eslint --fix` on the edited TypeScript file; output goes back to Claude to self-correct. |
| post-edit-swagger-sync.sh  | After a route (or validation) file edit, reminds Claude to keep the OpenAPI docs in sync.      |
