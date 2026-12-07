# Redis best practices (checklist)

Each item: what to do, then why. Mark each as done / missing / n.a.

## Do you need it?

- [ ] Add Redis only for shared state across processes: rate-limit counters with several API instances, BullMQ, or a cache you have measured a need for. One instance with in-memory rate limiting does not need it.
  Why: Redis is another thing to run, secure, patch and pay for, and another way to be down.

## Security

- [ ] **Never expose Redis to the internet.** Private network or VPC only; security group allows the app only. The dev compose file publishes the port without a password, which is for local use only.
- [ ] **Password or ACL user** in every shared and production environment; `REDIS_URL=redis://:password@host:6379` or `redis://user:password@host:6379`.
- [ ] **TLS in production**: `rediss://` (managed services require or offer it). Credentials otherwise cross the network in clear text.
- [ ] `REDIS_URL` is a secret: platform secret manager, never in git, an image or logs. The app logs the error but not the URL.
- [ ] Least-privilege ACL user if the service supports it (no `FLUSHALL`, `CONFIG`, `KEYS` for the app user).

## Behaviour when Redis is down

- [ ] Know it, then test it. With `rate-limit-redis`, a failed `INCR` surfaces as an error in the limiter middleware, which can turn into 5xx on every request. Decide deliberately: fail closed (current default, safe for auth endpoints), or fail open with a log and alert (better availability). `security-coverage` says to verify this by exercising it, not by assuming.
- [ ] `/health/ready` reports `redis: "disconnected"` with 503 so the load balancer stops sending traffic. Liveness (`/health/live`) never checks Redis, so an outage does not restart healthy pods.
- [ ] The shared connection logs once per outage (not once per retry) and reconnects in the background. Keep that behaviour.
- [ ] Never block startup on Redis retries forever without a log line that says what is wrong.

## Connections

- [ ] **Reuse connections.** One shared connection for the API (`getRedis()`); BullMQ workers get their own (they block). Do not create a client per request.
- [ ] Close on shutdown (`closeRedisIfUsed()` is already wired into server and worker shutdown).
- [ ] `maxRetriesPerRequest: null` is only for BullMQ workers. A request-path client should fail fast instead of hanging a request behind endless retries.

## Memory and eviction

- [ ] Set `maxmemory` and an explicit policy. Rate-limit keys expire on their own (window), so they are small and self-cleaning.
- [ ] **Sharing an instance:** BullMQ needs `maxmemory-policy noeviction` (evicting a queue key loses jobs). A cache wants `allkeys-lru`. These conflict: use separate instances (or separate managed clusters) for queues and cache. Do not rely on `SELECT` database numbers to separate them, since the eviction policy is per instance.
- [ ] Alert on memory use and on `evicted_keys > 0` for any instance that must not evict.
- [ ] Persistence: enable AOF (`appendonly yes`, as in the dev compose) if losing queued jobs on restart matters. Pure rate-limit or cache data can be lost safely.

## Keys

- [ ] Prefix every key by purpose (`rl:global:`, `rl:auth:`, `cache:user:`). Never share an unprefixed namespace with other apps.
- [ ] Every cache or counter key has a TTL. A key without one lives forever.
- [ ] Use `SCAN`, never `KEYS`, in application code. `KEYS` blocks the server.
- [ ] Keep values small. Large values and large collections cause latency spikes for everyone on the instance.

## If you add caching (not implemented in this boilerplate)

Add it as a port with a Redis adapter, like storage and jobs, so services do not import `ioredis`. Rules:

- [ ] Cache only data that is expensive to compute and tolerates staleness. Never cache per-user authorization decisions without a short TTL and an invalidation path.
- [ ] Always set a TTL; add jitter to avoid many keys expiring together.
- [ ] Invalidate on write (delete the key after the DB transaction commits). Postgres stays the source of truth.
- [ ] A cache failure must fall back to the database, never fail the request.
- [ ] Do not cache responses that include personal data under a shared key.
- [ ] Prevent stampedes on hot keys (single-flight or a short lock).

## Rate limiting specifics

- [ ] The client IP must be right: set `TRUST_PROXY_HOPS` to the real number of proxies, or every user behind the load balancer shares one counter (or an attacker spoofs `X-Forwarded-For`).
- [ ] The Redis store is skipped when `NODE_ENV=test` by design; the integration test covers the store directly.
- [ ] Keep the stricter `authRateLimiter` on login, register and refresh.
