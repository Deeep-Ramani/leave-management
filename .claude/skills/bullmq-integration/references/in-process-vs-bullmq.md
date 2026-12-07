# In-process vs BullMQ

| | `QUEUE_DRIVER=inprocess` (default) | `QUEUE_DRIVER=bullmq` |
| --- | --- | --- |
| Needs | Nothing | Redis + a worker process |
| Jobs survive a restart | No | Yes |
| Several API instances | Each runs its own jobs; status is per instance | Shared queue and status |
| Job status lookup | Only on the instance that received the job | Any instance |
| Slow jobs | Run in the API process (async, but share its CPU) | Run in the worker |
| Retries | In memory, lost if the process stops | Persisted |
| Schedules | Each API instance fires them (idempotent jobs only); built-in 5-field cron, UTC | Once across all workers; full cron |
| Result retention | Last 1,000 jobs in memory | `JOB_DEFAULTS` retention in Redis |
| Good for | Local dev, tests, small single-instance apps | Production, multi-instance, long or important jobs |

## Choose in-process when

One API instance, jobs are short, losing a queued job on restart is acceptable, and you do not want to run Redis.

## Choose BullMQ when

Jobs must survive deploys, you run more than one API instance, jobs are slow or CPU-heavy, you need reliable scheduling, or the status endpoint must work from any instance.

## What changes when you switch

- Install `redis` then `bullmq` (this skill, Phase 2), set `QUEUE_DRIVER=bullmq`, run `pnpm dev:worker`.
- Services, controllers and processors do not change. They use `getQueue(...)` and `JobContext`.
- Job data must survive JSON serialization (see best-practices).
- Jobs created under `inprocess` are not migrated: drain or accept the loss before switching.
- With in-process, a nightly schedule on N instances runs N times: keep scheduled jobs idempotent (the refresh-token purge and the report are).
