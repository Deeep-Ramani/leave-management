---
description: Draft + create a conventional-commit message from staged changes
argument-hint: [optional hint about the scope or intent]
---

Walk these steps in order.

## Step 0 — Repo check

`git rev-parse --is-inside-work-tree` first. If it isn't a git repo, say so and stop — don't `git init` without being asked.

## Step 1 — Survey

Run in parallel:

- `git status`
- `git diff --staged` (and `git diff` if anything is unstaged — flag this)
- `git log -10 --oneline` (to mirror the repo's tone)

If nothing is staged AND nothing is modified, stop and say so.
If there are unstaged changes, ask whether to include them before staging.

## Step 2 — Draft

Compose the message in Conventional Commits format:

```
type(scope): subject

[optional body, wrap at 100]

[optional BREAKING CHANGE: ...]
[optional Refs #N / Fixes #N]
```

- **type**: one of `feat`, `fix`, `refactor`, `perf`, `docs`, `style`, `test`, `build`, `ci`, `chore`, `revert`.
- **scope**: resource name (`auth`, `user`, `role`, `department`, `project`, `file`) or area (`common`, `config`, `database`, `prisma`, `docker`, `docs`, `tests`, `ci`, `deps`). Omit if truly cross-cutting.
- **subject**: imperative mood, lowercase, no trailing period, ≤72 chars. Describe _what_, not the files.
- **body** (optional): explain the _why_ — the diff already shows the _what_.
- **BREAKING CHANGE**: footer if the change breaks consumers (e.g. a v1 route contract change — this repo copies breaking changes to a `v2` route instead of mutating v1 in place, per the routes convention).

If `$ARGUMENTS` provides a hint about scope/intent, use it.

## Step 3 — Confirm

Show the user the drafted message. **Do not run `git commit` yet.** Ask explicitly: "Commit with this message?"

## Step 4 — Commit

On approval, run:

```bash
git commit -m "$(cat <<'EOF'
<message>
EOF
)"
```

(HEREDOC preserves multi-line formatting.)

## Step 5 — Verify

After the commit, run `git status` to confirm it succeeded and the tree is clean (or shows expected residue).

## Hard rules

- **Never** add `Co-Authored-By: Claude …` or any "generated with" trailer. Humans own commits on this repo.
- **Never** use `--no-verify`. This repo has a real Husky pre-commit hook (`.husky/pre-commit` → `pnpm lint-staged`, configured in `package.json`) that runs `eslint --fix` + `prettier --write` on staged files — skipping it lets unlinted/unformatted code land. If the hook fails, fix the cause and re-commit.
- **Never** `--amend` an existing commit unless the user explicitly asks. Make a new commit.
- **Never** stage `.env`, `.env.test`, `.env.local`, or anything that looks like a secret. Warn and skip.
- If the pre-commit hook fails, the commit did NOT happen — fix the issue, re-stage if needed, create a NEW commit (not `--amend`).
