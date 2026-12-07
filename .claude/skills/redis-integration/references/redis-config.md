# Redis configuration

For the user to apply. Managed services expose most of these as parameters or a console toggle.

## redis.conf (self-hosted)

```conf
requirepass <long-random-password>   # or use ACLs below
bind 10.0.0.5                         # private interface, never 0.0.0.0 on a public host
protected-mode yes
maxmemory 512mb
maxmemory-policy noeviction           # required if BullMQ uses this instance; allkeys-lru for a pure cache
appendonly yes                        # durable queues; skip for rate-limit-only or cache-only
tls-port 6380                         # plus tls-cert-file, tls-key-file, tls-ca-cert-file
port 0                                # disable the plain port once TLS works
```

## ACL user for the app

```
ACL SETUSER app on >password ~* +@all -@dangerous
```

`-@dangerous` removes `FLUSHALL`, `CONFIG`, `KEYS`, `SHUTDOWN` and similar. BullMQ needs scripting and Lua, which `+@all -@dangerous` still allows. Test the queue after tightening.

## Local Docker (development)

`integrations/redis/docker-compose.snippet.yml` publishes the port without a password. That is fine on a laptop. To harden locally:

```yaml
command: ['redis-server', '--appendonly', 'yes', '--requirepass', '${REDIS_PASSWORD}']
```

and set `REDIS_URL=redis://:${REDIS_PASSWORD}@localhost:6382`. Do not reuse a production password.

## Managed services (ElastiCache, Redis Cloud, Upstash)

- Enable in-transit encryption and AUTH; use the `rediss://` endpoint.
- Place the cache in private subnets and allow only the app's security group.
- ElastiCache: set the parameter group `maxmemory-policy`. Cluster mode needs a cluster-aware client and hash-tagged BullMQ prefixes; this boilerplate assumes a single node or primary/replica endpoint.
- Serverless or per-request-billed Redis can be expensive for BullMQ polling; check the pricing before choosing it for queues.

## Checks

```bash
redis-cli -u "$REDIS_URL" ping                       # PONG
redis-cli -u "$REDIS_URL" config get maxmemory-policy
redis-cli -u "$REDIS_URL" info memory | head
redis-cli -u "$REDIS_URL" info stats | grep evicted_keys
```
