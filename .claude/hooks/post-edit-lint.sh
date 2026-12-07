#!/usr/bin/env bash
# PostToolUse hook — runs `eslint --fix` on the edited TypeScript file (if any).
#
# Reads the JSON tool-result envelope on stdin (Claude Code passes it). We extract
# `tool_input.file_path` and lint it. Failures are non-fatal — eslint output goes
# back to Claude, which can self-correct on the next turn.
#
# This runs earlier than the Husky pre-commit hook (`.husky/pre-commit` -> `pnpm
# lint-staged`) — that one is the final gate at commit time; this one gives
# feedback immediately after the edit that caused it.

set -u

if ! command -v jq >/dev/null 2>&1; then
  exit 0   # no jq -> silently no-op rather than block edits
fi

input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')

[[ -z "$file" ]] && exit 0
[[ ! "$file" =~ \.(ts|tsx|mts|cts)$ ]] && exit 0
[[ ! -f "$file" ]] && exit 0

# Skip generated / build artefacts.
case "$file" in
  */dist/*|*/coverage/*|*/node_modules/*|*/prisma/migrations/*) exit 0 ;;
esac

# Run from repo root so eslint picks up the flat config (eslint.config.mjs).
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0

pnpm exec eslint --fix --no-warn-ignored "$file" >&2 || true
exit 0
