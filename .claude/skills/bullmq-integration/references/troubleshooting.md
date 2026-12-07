# Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Boot error: "BullMQ integration is not installed" | Adapter files not copied | Phase 2 / `integrations/bullmq/README.md` |
| Boot error: "Redis integration is not installed" or "REDIS_URL is required" | Redis integration missing | Install `redis-integration` first |
| `Cannot find package 'bullmq'` | Package not installed | `pnpm add bullmq@<version in deps.json>` |
| `pnpm dev:worker` script not found | Scripts not added | Add the entries from `integrations/bullmq/scripts.json` |
| Worker exits: "QUEUE_DRIVER is not bullmq" | Env mismatch between API and worker | Set `QUEUE_DRIVER=bullmq` for both |
| Job stays `waiting` forever | No worker running, or worker uses another Redis or queue name | Start the worker; compare `REDIS_URL`; check the queue name |
| Status endpoint returns 404 for a job just created | API and worker use different Redis, or the job was removed by retention | Same `REDIS_URL`; check `removeOnComplete` |
| Job runs twice | Retry after a stall or crash; non-idempotent processor | Make the processor idempotent; avoid blocking the event loop |
| Log "Missing lock for job" / job marked stalled | Event loop blocked longer than `lockDuration` | Split the work, make it async, or raise `lockDuration` |
| Job fails instantly with a `Dates are strings` style bug | JSON serialization of data | Convert on read; keep data JSON-safe |
| Warning "Eviction policy is allkeys-lru. It should be noeviction" | Redis eviction policy | `CONFIG SET maxmemory-policy noeviction` (and persist it) |
| Redis memory keeps growing | No retention bounds or large results | Set `removeOnComplete`/`removeOnFail`; return small results |
| Scheduled job fires many times | In-process driver on several instances | Use BullMQ, or make the job idempotent |
| Scheduled job never fires | Worker not running (BullMQ), or the pattern is unsupported (in-process) | Run the worker; use `*`, numbers, lists or `*/n` for in-process |
| Jobs killed mid-run at deploy | Stop grace period shorter than the job | Raise `SHUTDOWN_TIMEOUT_MS` and the orchestrator grace period |
