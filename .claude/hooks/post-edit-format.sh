#!/usr/bin/env bash
# PostToolUse hook — runs `prettier --write` on any edited file Prettier supports.
#
# Reads the JSON tool-result envelope on stdin. Extracts `tool_input.file_path`,
# checks Prettier knows how to format that path, and writes the formatted output
# back. Never fails the tool call.

set -u

if ! command -v jq >/dev/null 2>&1; then
  exit 0
fi

input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')

[[ -z "$file" ]] && exit 0
[[ ! -f "$file" ]] && exit 0

case "$file" in
  */dist/*|*/coverage/*|*/node_modules/*|*/prisma/migrations/*) exit 0 ;;
esac

cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0

# `--check-ignore` first so we don't fight `.prettierignore`.
if pnpm exec prettier --check-ignore "$file" >/dev/null 2>&1; then
  exit 0
fi

pnpm exec prettier --write --log-level warn "$file" >&2 || true
exit 0
