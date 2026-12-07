#!/usr/bin/env bash
# Read-only state report for the S3 integration. Prints env var NAMES only, never values.
# Run from the repo root: bash .claude/skills/s3-integration/scripts/check-s3.sh
set -u

ADAPTER=src/modules/file/storage/s3-storage.service.ts
ok() { printf '  [ok]   %s\n' "$1"; }
no() { printf '  [--]   %s\n' "$1"; }

echo "S3 integration state"

[ -f integrations/s3/README.md ] && ok "integrations/s3 present (source of truth)" || no "integrations/s3 missing"
[ -f "$ADAPTER" ] && ok "adapter installed: $ADAPTER" || no "adapter not installed"

for pkg in @aws-sdk/client-s3 @aws-sdk/s3-request-presigner; do
  if grep -q "\"$pkg\"" package.json 2>/dev/null; then ok "$pkg in package.json"; else no "$pkg not in package.json"; fi
done

if [ -f .env ]; then
  driver=$(grep -E '^STORAGE_DRIVER=' .env | tail -1 | cut -d= -f2-)
  echo "  .env STORAGE_DRIVER=${driver:-<unset, defaults to local>}"
  for name in CLOUD_STORAGE_BUCKET CLOUD_STORAGE_REGION CLOUD_STORAGE_ACCESS_KEY CLOUD_STORAGE_SECRET_KEY CLOUD_STORAGE_ENDPOINT; do
    val=$(grep -E "^$name=" .env | tail -1 | cut -d= -f2-)
    if [ -n "${val:-}" ]; then ok "$name set"; else no "$name empty or unset"; fi
  done
else
  no ".env not found"
fi

stray=$(grep -rln "@aws-sdk" src 2>/dev/null | grep -v "^$ADAPTER$" || true)
if [ -z "$stray" ]; then ok "no @aws-sdk import outside the adapter"; else echo "  [!!]   @aws-sdk referenced in:"; echo "$stray" | sed 's/^/           /'; fi

if git check-ignore -q .env 2>/dev/null; then ok ".env is git-ignored"; else no ".env is NOT git-ignored (or missing)"; fi
