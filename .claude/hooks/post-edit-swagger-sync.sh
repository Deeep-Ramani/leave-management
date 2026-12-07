#!/usr/bin/env bash
# PostToolUse hook — reminds Claude to keep the OpenAPI registrations in sync
# when a route file or validation schema changes.
#
# Docs here are contract-first (@asteasolutions/zod-to-openapi), no hand-maintained
# spec file: every route file calls `registry.registerPath({ method, path, ... })`
# right above each `router.<verb>(...)` line in src/modules/*/*.routes.ts, using
# the same Zod schemas from src/modules/*/*.validation.ts that `validate()` uses.
# src/config/swagger.ts (`buildOpenApiDocument`) turns the registry into the
# document served at /docs — a missing or stale registerPath IS a stale doc.

set -u

if ! command -v jq >/dev/null 2>&1; then
  exit 0
fi

input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')

[[ -z "$file" ]] && exit 0
[[ ! -f "$file" ]] && exit 0

case "$file" in
  */node_modules/*|*/dist/*|*/coverage/*|*/.git/*) exit 0 ;;
esac

case "$file" in
  */modules/*/*.routes.ts|*/modules/*/*.routes.v*.ts)
    NOTE='verify every router line still has a registry.registerPath({...}) directly above it (method + full mounted path with {param}, request params/query/body from the same Zod schemas validate() uses, responses via successResponse/paginatedResponse/errorResponse, security: bearerAuth if behind authenticate). A NEW route file must also be added to the ROUTERS map in tests/integration/openapi.test.ts.'
    ;;
  */modules/*/*.validation.ts)
    NOTE='request schemas flow into /docs automatically via registerPath; if you added/renamed an export, check the registerPath calls in the matching src/modules/*/*.routes.ts still reference it, and that response schemas (with .meta({ id })) still match what the service actually returns.'
    ;;
  *)
    exit 0
    ;;
esac

printf '%s' "$input" | jq -n \
  --arg file "$file" \
  --arg note "$NOTE" \
  '{
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: ("After editing \($file): \($note) Apply the swagger-sync skill checklist and run `node .claude/skills/swagger-sync/scripts/verify_swagger.js` before considering this change done.")
    }
  }'
