#!/usr/bin/env bash
# Read-only state report for the Redis integration. Never prints REDIS_URL (it may hold a password).
# Run from the repo root: bash .claude/skills/redis-integration/scripts/check-redis.sh
set -u
ok() { printf '  [ok]   %s\n' "$1"; }
no() { printf '  [--]   %s\n' "$1"; }

echo "Redis integration state"
[ -f integrations/redis/README.md ] && ok "integrations/redis present (source of truth)" || no "integrations/redis missing"
for f in src/config/redis.ts src/common/middlewares/redis-rate-limit-store.ts; do
  [ -f "$f" ] && ok "installed: $f" || no "not installed: $f"
done
for pkg in ioredis rate-limit-redis; do
  grep -q "\"$pkg\"" package.json 2>/dev/null && ok "$pkg in package.json" || no "$pkg not in package.json"
done

if [ -f .env ]; then
  for name in RATE_LIMIT_STORE QUEUE_DRIVER; do
    val=$(grep -E "^$name=" .env | tail -1 | cut -d= -f2-)
    echo "  .env $name=${val:-<unset, uses default>}"
  done
  url=$(grep -E '^REDIS_URL=' .env | tail -1 | cut -d= -f2-)
  [ -n "${url:-}" ] && ok "REDIS_URL set" || no "REDIS_URL empty or unset"
  case "${url:-}" in rediss://*) ok "REDIS_URL uses TLS (rediss://)";; redis://*) no "REDIS_URL is plain redis:// (fine locally, use rediss:// in production)";; esac
else
  no ".env not found"
fi

stray=$(grep -rlE "from '(ioredis|rate-limit-redis)'" src 2>/dev/null | grep -v -E '^src/(config/redis\.ts|common/middlewares/redis-rate-limit-store\.ts)$' || true)
if [ -z "$stray" ]; then ok "no ioredis/rate-limit-redis import outside the adapter files"; else echo "  [!!]   referenced in:"; echo "$stray" | sed 's/^/           /'; fi
git check-ignore -q .env 2>/dev/null && ok ".env is git-ignored" || no ".env is NOT git-ignored (or missing)"
