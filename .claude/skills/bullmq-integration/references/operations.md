# Operating BullMQ

## Run

```bash
pnpm dev            # API
pnpm dev:worker     # worker (registers the schedules)
# production: node --import ./dist/instrument.js dist/worker.js   (same image as the API)
```

In Docker, the `worker` service from `docker-compose.snippet.yml` uses the same image with a different command and no HTTP healthcheck. Give it a stop grace period longer than the longest job (`stop_grace_period`, or `terminationGracePeriodSeconds` on Kubernetes).

## Sizing

- Start with 1 worker process per queue set, `concurrency` 1 to 5 per queue (`bullmq-workers.ts`).
- Scale out by adding worker instances; scale up with `concurrency` only for I/O-bound jobs.
- Watch the oldest waiting job's age: if it grows, add capacity.

## Inspect with redis-cli

```bash
redis-cli -u "$REDIS_URL" --scan --pattern 'bull:reports:*' | head
redis-cli -u "$REDIS_URL" llen bull:reports:wait
redis-cli -u "$REDIS_URL" zcard bull:reports:failed
redis-cli -u "$REDIS_URL" zcard bull:reports:delayed
```

Do not run `FLUSHALL` on a shared instance. To clear one queue use `queue.obliterate()` from a script, not manual key deletion.

## Retry or clean failed jobs

Use a one-off script that imports `getQueue` from `src/jobs/index.ts`, or a dashboard behind admin auth. Fix the cause first, otherwise the retry fails the same way.

## Deploys

1. Stop the worker with SIGTERM and wait for running jobs.
2. Deploy; start the new worker. Waiting jobs stay in Redis.
3. If a job's payload shape changed, keep the processor accepting the old shape until old jobs have drained.

## Redis outage

Workers and the API reconnect on their own. Producers that call `add()` during the outage get an error: the endpoint returns 5xx (it does not silently drop the job). `/health/ready` goes 503 so traffic stops. Jobs already stored are safe if Redis persistence (AOF) is on.
