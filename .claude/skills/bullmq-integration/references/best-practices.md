# BullMQ best practices (checklist)

Each item: what to do, then why. Mark each as done / missing / n.a.

## Design

- [ ] **Idempotent processors.** BullMQ delivers at least once: a worker crash, a lock timeout or a retry re-runs the job. Make the effect safe to repeat (upsert, a unique key, "send only if not sent").
- [ ] **Small payloads.** Put ids and parameters in `data`, load the rest inside the processor. Big payloads cost Redis memory and are copied on every retry.
- [ ] **No secrets or personal data in job data or results.** Jobs are readable in Redis and in any dashboard. Pass a user id, not a token or a password.
- [ ] **Small results.** The return value is stored in Redis until it is removed. For large output (a full report), write it to Postgres or object storage and return a reference.
- [ ] **Enqueue after the database commit.** Adding a job inside an open transaction can run it before the data exists. If a lost job is not acceptable, use an outbox table, or accept that a crash between commit and enqueue can drop the job.
- [ ] **Dedupe with `jobId`** when the same work may be requested twice (`add(name, data, { jobId })`). The port exposes `add(name, data)` only; extend the port deliberately if you need it.
- [ ] Keep one concern per queue and name jobs by what they do. Separate queues for jobs with different concurrency or priority, so a slow report never starves a fast email.

## Retries and failure

- [ ] Set `attempts` and exponential `backoff` (`JOB_DEFAULTS`: 3 attempts, 5 s base). Do not retry errors that cannot succeed (bad input): throw `UnrecoverableError` or validate before enqueueing.
- [ ] Report to Sentry only after the **last** attempt fails (the worker does this) so retries do not spam.
- [ ] Failed jobs stay in Redis (`removeOnFail`) so they can be inspected and retried. Bound them by count and age.
- [ ] Alert on a growing failed count or an old oldest-waiting job, not only on errors.

## Redis memory

- [ ] Redis uses `maxmemory-policy noeviction` (see `redis-integration`). BullMQ warns at startup otherwise.
- [ ] Bound retention: `removeOnComplete` and `removeOnFail` by `count` and `age` (set in `JOB_DEFAULTS`). Unbounded retention is the most common way a queue fills Redis.
- [ ] Use a key prefix or a dedicated Redis per environment so dev and prod never share queues.

## Concurrency and long jobs

- [ ] Set `concurrency` per worker to what the job can bear (CPU-bound: about the core count; I/O-bound: higher). Scale throughput by adding worker instances too.
- [ ] A job that blocks the event loop (CPU work) can lose its lock and be marked **stalled** and re-run. Keep processors async, split big work into smaller jobs, or run CPU work in a sandboxed processor or child process.
- [ ] For very long jobs, tune `lockDuration` rather than letting the job stall.

## Schedules

- [ ] Register schedules from the **worker** (the adapter's `schedule()` upserts, so it is safe on every start). The schedule lives in Redis, so it fires once however many workers run.
- [ ] Cron is UTC. Name schedules (`id`) so a redeploy updates rather than duplicates them.
- [ ] A missed tick (all workers down) is not backfilled. If a job must catch up, make it process "everything since last run".

## Process and shutdown

- [ ] Run the worker as its own process or service (same image, different command). Do not run workers inside the API in production.
- [ ] On SIGTERM: `worker.close()` waits for running jobs; the shutdown timeout (`SHUTDOWN_TIMEOUT_MS`) must be longer than your longest job, or jobs get killed and retried. Set the orchestrator's stop grace period to match.
- [ ] Close queues, then Redis (`closeJobs()`, then `closeRedis()`), as the entrypoints do.
- [ ] Each worker uses its own Redis connection with `maxRetriesPerRequest: null`; do not reuse the API's shared connection for workers.

## Observability

- [ ] Log job id, queue and name on start, completion and failure (the worker does). Include `attemptsMade` and `willRetry`.
- [ ] Optional dashboard (Bull Board): mount it behind admin authentication or run it on an internal port only. It can retry and delete jobs.
- [ ] Propagate the request id into job data if you need to trace an HTTP request through to its job.

## Testing

- [ ] Unit-test the processor as a plain function (no queue).
- [ ] Test the driver end to end against a real Redis (`integrations/bullmq/tests/bullmq-jobs.test.ts`): mocks hide serialization and retry behaviour.
- [ ] Remember that BullMQ serializes data as JSON: `Date` becomes a string, `undefined` is dropped, a `Map` becomes `{}`.
