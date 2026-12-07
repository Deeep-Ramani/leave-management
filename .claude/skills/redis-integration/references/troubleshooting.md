# Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Boot error: "REDIS_URL is required when RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq" | Redis selected, no URL | Set `REDIS_URL` |
| Boot error: "Redis integration is not installed" | Adapter files not copied | Phase 2 of the skill / `integrations/redis/README.md` |
| `Cannot find package 'ioredis'` or `'rate-limit-redis'` | Packages not installed | `pnpm add` versions from `deps.json` |
| `/health/ready` 503 with `redis: "disconnected"` | Redis down, wrong URL, firewall, or auth failed | `redis-cli -u "$REDIS_URL" ping`; check password, TLS (`rediss://`), security group |
| Log "Redis connection lost, retrying in the background" | Network drop or restart | Expected during an outage; it logs once and reconnects. Persisting means the URL is wrong |
| `NOAUTH Authentication required` or `WRONGPASS` | Missing or wrong password | Put the password in `REDIS_URL` |
| `ECONNRESET` / handshake errors with a managed service | TLS required but `redis://` used | Use `rediss://` |
| Every user gets 429 behind a load balancer | All requests appear to come from the proxy IP | Set `TRUST_PROXY_HOPS` to the real proxy count |
| Rate limits not shared between instances | `RATE_LIMIT_STORE` still `memory`, or running with `NODE_ENV=test` | Set `RATE_LIMIT_STORE=redis`; the store is off in test mode by design |
| Many 5xx right after Redis went down | Limiter fails closed on store errors | Decide fail-closed vs fail-open (see best-practices); verify by stopping Redis |
| Memory grows without bound | Keys without TTL, or large values | `redis-cli --bigkeys`, check TTLs; set `maxmemory` |
| BullMQ jobs disappeared | Instance evicts keys | Set `maxmemory-policy noeviction` or use a separate instance |
