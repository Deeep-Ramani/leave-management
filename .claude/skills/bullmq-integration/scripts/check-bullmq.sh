#!/usr/bin/env bash
# Read-only state report for the BullMQ integration. Never prints REDIS_URL.
# Run from the repo root: bash .claude/skills/bullmq-integration/scripts/check-bullmq.sh
set -u
ok() { printf '  [ok]   %s\n' "$1"; }
no() { printf '  [--]   %s\n' "$1"; }

echo "BullMQ integration state"
[ -f integrations/bullmq/README.md ] && ok "integrations/bullmq present (source of truth)" || no "integrations/bullmq missing"
for f in src/config/redis.ts src/jobs/bullmq-queue.ts src/jobs/bullmq-workers.ts src/worker.ts; do
  [ -f "$f" ] && ok "installed: $f" || no "not installed: $f"
done
grep -q '"bullmq"' package.json 2>/dev/null && ok "bullmq in package.json" || no "bullmq not in package.json"
grep -q '"dev:worker"' package.json 2>/dev/null && ok "worker scripts present" || no "dev:worker/start:worker scripts missing"

if [ -f .env ]; then
  val=$(grep -E '^QUEUE_DRIVER=' .env | tail -1 | cut -d= -f2-)
  echo "  .env QUEUE_DRIVER=${val:-<unset, defaults to inprocess>}"
  url=$(grep -E '^REDIS_URL=' .env | tail -1 | cut -d= -f2-)
  [ -n "${url:-}" ] && ok "REDIS_URL set" || no "REDIS_URL empty or unset (required for bullmq)"
else
  no ".env not found"
fi

stray=$(grep -rlE "from 'bullmq'" src 2>/dev/null | grep -v -E '^src/(jobs/bullmq-queue\.ts|jobs/bullmq-workers\.ts|worker\.ts)$' || true)
if [ -z "$stray" ]; then ok "no bullmq import outside the adapter files"; else echo "  [!!]   referenced in:"; echo "$stray" | sed 's/^/           /'; fi
