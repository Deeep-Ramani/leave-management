---
name: bullmq-integration
description: Use when the user wants to enable, configure, review or troubleshoot durable background jobs with BullMQ in this project — e.g. "use BullMQ", "set QUEUE_DRIVER=bullmq", "run a worker", "jobs are lost on restart", "add a new queue or job", "retry/backoff settings", "jobs stuck or stalled", "schedule a nightly job", "scale workers". Installs the optional integrations/bullmq adapter (after the Redis integration) deterministically, then applies queue best practices. Also use when adding a job or queue to the job port, regardless of driver.
---

# BullMQ integration

## Goal

Background work is durable where it must be, idempotent, bounded in memory, observable, and shut down cleanly. Two jobs, in order: **install** the adapter (mechanical), then **review** against best practices (judgement).

Core ships a job port (`src/jobs/job-queue.interface.ts`) with an **in-process** default: jobs run inside the API process, are kept in memory and are lost on restart. The BullMQ adapter lives in `integrations/bullmq/` and needs the Redis integration. `integrations/bullmq/` is the single source of truth: never retype adapter code from memory or from this skill.

## Precedence

- `redis-integration` owns Redis itself (security, eviction, TLS). Install it first. This skill only adds what is queue-specific.
- `error-handling` owns error codes for job endpoints; `security-coverage` wins on what may be logged or stored in job data.
- When adding a **new job or queue** (any driver), follow "Adding a job" below. It does not change the adapter.
- Never edit `integrations/bullmq/src/` as part of an install.

## Phase 1: Discover (read-only)

Run `bash .claude/skills/bullmq-integration/scripts/check-bullmq.sh`. It reports, without changing anything: whether the Redis and BullMQ adapter files are installed, whether `bullmq` is in `package.json`, the `QUEUE_DRIVER` value in `.env`, whether the worker scripts exist, and any `bullmq` import outside the adapter files.

Also read `src/jobs/index.ts`, `src/jobs/job-definitions.ts` and `integrations/bullmq/README.md` to confirm they still agree. If not, stop and report the difference.

Ask the user only what the files cannot answer:

1. Do jobs need to survive restarts, or run on more than one API instance, or be processed by separate workers? If none, recommend keeping `inprocess`.
2. Where does the worker run (same image as a second container/service)? Where does Redis run (see `redis-integration`)?
3. Is the Redis instance shared with a cache? BullMQ needs `noeviction`; see `redis-integration`.

## Phase 2: Install (deterministic; skip if already installed)

1. Install the Redis integration first (the `redis-integration` skill, Phase 2).
2. Follow `integrations/bullmq/README.md` exactly: copy the files, `pnpm add` the version in `deps.json`, add the two scripts from `scripts.json` to `package.json`, merge `env.fragment`, merge `docker-compose.snippet.yml`.
3. Set `QUEUE_DRIVER=bullmq`.

If a step does not match what is on disk, stop and report. Do not improvise. Running the install twice must give an identical diff.

## Phase 3: Review against best practices

Walk `references/best-practices.md` against the real project. Report each item as done, missing or not applicable; apply only what the user agrees to.

Minimum bar before calling it done:

- The Redis instance uses `maxmemory-policy noeviction` and is private and authenticated.
- Processors are idempotent: a retried or duplicated job produces no duplicate side effects.
- Job data holds ids and small values, never secrets or large blobs.
- Retries, backoff and retention are set (`JOB_DEFAULTS`), and a final failure is reported once.
- The worker shuts down gracefully (SIGTERM closes workers and waits for running jobs).
- Schedules are registered by the worker only, so they fire once.

## Adding a job

1. Name it in `src/jobs/job-definitions.ts` (`REPORT_JOBS` or a new `*_JOBS` object); add a new queue name and its payload type in `QUEUE_NAMES` and `QueueJobData` only if it needs its own concurrency or retention.
2. Write the processor as a plain `async (job: JobContext<T>) => result` in the owning module (`<module>.processor.ts`). No BullMQ or queue-library imports.
3. Register it in `src/jobs/handlers.ts` and, for a new queue, in `src/jobs/index.ts` (both drivers) and in `integrations/bullmq/src/jobs/bullmq-workers.ts`.
4. Enqueue through `getQueue(name).add(...)` from a service, never from a controller.
5. For a repeating job add it to `src/jobs/schedules.ts` (5-field UTC cron, numbers/lists/`*/n` only; BullMQ also accepts full cron, but keep it portable).
6. Unit-test the processor with the service mocked (see `tests/unit/report.processor.test.ts`); the in-process queue gives end-to-end coverage without Redis (see `tests/integration/report.test.ts`).
7. If the job is exposed over HTTP, the `swagger-sync` skill applies.

## Phase 4: Verify

1. `pnpm typecheck && pnpm lint`
2. Start Redis, then `QUEUE_DRIVER=bullmq pnpm test`: the `bullmq-jobs` test starts real workers and runs a report through the API.
3. `pnpm dev` and `pnpm dev:worker` side by side; `POST /api/v1/reports/departments`, then poll the returned job id until `completed`.
4. Restart the worker mid-job and confirm the job is retried, not lost. Stop the API and confirm the queued job still completes.
5. Without the adapter files, `QUEUE_DRIVER=bullmq` must fail at startup with the "BullMQ integration is not installed" message.

If a step cannot run (no Redis available), say it was not verified. Do not report it as passing.

## References

- `references/best-practices.md`: the checklist and reasons.
- `references/in-process-vs-bullmq.md`: how to choose, and what changes when you switch.
- `references/operations.md`: sizing workers, monitoring, scaling, shutdown.
- `references/troubleshooting.md`: symptom to cause to fix.
