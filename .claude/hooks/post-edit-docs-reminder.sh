#!/usr/bin/env bash
# PostToolUse hook — reminds Claude to update README.md
# when a source file change affects a documented pattern.
#
# Outputs additionalContext JSON only when the edited file is a source file that
# might affect documented patterns (folder layout, naming, route wiring, config,
# auth flow, response envelope, etc.). Skips doc files themselves to avoid
# infinite loops.

set -u

if ! command -v jq >/dev/null 2>&1; then
  exit 0
fi

input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')

[[ -z "$file" ]] && exit 0
[[ ! -f "$file" ]] && exit 0

# Skip non-source files and doc files themselves.
case "$file" in
  */node_modules/*|*/dist/*|*/coverage/*|*/.git/*) exit 0 ;;
  */README.md) exit 0 ;;
  *.json|*.lock|*.log|*.png|*.jpg|*.svg) exit 0 ;;
esac

printf '%s' "$input" | jq -n \
  --arg file "$file" \
  '{
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: ("After editing \($file): if this change affects folder layout, naming conventions, route wiring, env vars, config, auth flow, the Prisma schema, or any other pattern documented in README.md — update those docs now as part of this change.")
    }
  }'
