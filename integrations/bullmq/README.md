# BullMQ integration (optional)

Replaces the in-process job runner with **BullMQ and a separate worker process**: jobs stored in Redis, retries
that survive restarts, schedules that fire once across many instances, and workers you can scale independently.
Core runs without it (`QUEUE_DRIVER=inprocess`: jobs run inside the API process, are kept in memory and are lost
on restart). Follow the steps in order; each ends with a check.

> Prefer the Claude skill? `bullmq-integration` (in `.claude/skills/`) runs these steps and then reviews your
> setup against queue best practices. This README is the manual path.

## When to use this

Use BullMQ when jobs must survive deploys and restarts, you run more than one API instance, jobs are slow or
CPU-heavy, or the job status must be readable from any instance. For one instance and short, disposable jobs the
default is enough: see `.claude/skills/bullmq-integration/references/in-process-vs-bullmq.md`.

## Prerequisites

| Need                                                     | How to check                                  |
| -------------------------------------------------------- | --------------------------------------------- |
| Project already runs on core (`pnpm dev` works)          | `curl http://localhost:5200/health/live`      |
| Node 22.13+ (`.nvmrc` pins 24) and pnpm 12               | `node -v`, `pnpm -v`                          |
| Docker (local Redis), or a Redis you can reach           | `docker --version`                            |
| **The Redis integration installed and passing**          | Complete `integrations/redis/README.md` first |
| Two terminals (API and worker run as separate processes) |                                               |
| A clean git working tree                                 | `git status`                                  |

## Step 1: Install the Redis integration

Follow `integrations/redis/README.md` through its Verify step. Check: `GET /health/ready` shows
`"redis":"connected"` and `REDIS_URL` is set in `.env`.

## Step 2: Copy the files

From the repo root:

```bash
cp integrations/bullmq/src/jobs/bullmq-queue.ts   src/jobs/bullmq-queue.ts
cp integrations/bullmq/src/jobs/bullmq-workers.ts src/jobs/bullmq-workers.ts
cp integrations/bullmq/src/worker.ts              src/worker.ts
cp integrations/bullmq/tests/bullmq-jobs.test.ts  tests/integration/bullmq-jobs.test.ts
```

Do not edit the copied files. Check: `git status` shows four new files.

## Step 3: Install the package

Version is pinned in `deps.json` (which also records that it requires the `redis` integration):

```bash
pnpm add bullmq@6.3.11
```

## Step 4: Add the worker scripts

Add these two entries to `scripts` in `package.json` (also in `scripts.json`):

```json
"dev:worker": "tsx watch --import ./src/instrument.ts src/worker.ts",
"start:worker": "node --import ./dist/instrument.js dist/worker.js"
```

Check: `grep worker package.json` shows both scripts.

## Step 5: Configure environment

Add to **`.env`** (see `env.fragment`):

```bash
QUEUE_DRIVER=bullmq
REDIS_URL=redis://localhost:6382
```

`REDIS_URL` should already be there from the Redis integration. **The API and the worker must use the same
`QUEUE_DRIVER` and `REDIS_URL`**, otherwise jobs sit in the queue unprocessed. Add the variable names to
`.env.example`.

## Step 6: Docker (only if you run the API in containers)

Merge `docker-compose.snippet.yml` (the `worker` service, and `QUEUE_DRIVER: bullmq` in the shared `x-app`
environment) into `docker-compose.yml`. The worker uses the **same image** as the API with a different command:
`node --import ./dist/instrument.js dist/worker.js`. Skip this step when you run with `pnpm dev` locally.

## Step 7: Run it

Two terminals, Redis already running:

```bash
# terminal 1
pnpm dev
# terminal 2
pnpm dev:worker
```

Expected in terminal 2: `Worker started {"queues":["reports","maintenance"]}`. The worker also registers the two
nightly schedules (daily department report, refresh-token purge). Only the worker registers them, so they fire
once however many workers run.

## Step 8: Verify

1. `pnpm typecheck && pnpm lint` passes.
2. Automated end-to-end test (starts real workers, goes through the API, needs Redis up):

   ```bash
   QUEUE_DRIVER=bullmq pnpm test
   ```

   Expected: `bullmq-jobs.test.ts` passes 2 of 2.

3. By hand, with the API and worker running:

   ```bash
   TOKEN=$(curl -s -X POST localhost:5200/api/v1/auth/login -H 'Content-Type: application/json' \
     -d '{"email":"manager@bopl.dev","password":"Passw0rd!"}' | node -p "JSON.parse(require('fs').readFileSync(0)).data.accessToken")

   curl -s -X POST localhost:5200/api/v1/reports/departments -H "Authorization: Bearer $TOKEN"
   # -> 202 {"data":{"jobId":"1"}}
   curl -s localhost:5200/api/v1/reports/1 -H "Authorization: Bearer $TOKEN"
   # -> state "completed" and a "result" array (run `pnpm seed` first so there are departments)
   ```

   Seed users come from `pnpm seed` (password defaults to `Passw0rd!`). Only `admin` and `manager` can call the
   reports endpoints.

4. Durability check: stop the worker (Ctrl+C), queue another report, then start the worker again. Expected: the
   job is still there and completes. With the in-process driver it would have been lost.
5. In Redis: `redis-cli -p 6382 --scan --pattern 'bull:reports:*' | head` shows the queue keys.

## What you should see when it is wrong

| Symptom                                                                  | Cause and fix                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Startup: "BullMQ integration is not installed"                           | Step 2 not done                                                                       |
| Startup: "Redis integration is not installed" or "REDIS_URL is required" | Step 1 not done                                                                       |
| `Cannot find package 'bullmq'`                                           | Step 3 not done                                                                       |
| `pnpm dev:worker` says script not found                                  | Step 4 not done                                                                       |
| Worker exits: "QUEUE_DRIVER is not bullmq"                               | `.env` mismatch: set `QUEUE_DRIVER=bullmq` for the worker too                         |
| Job stays `waiting` forever                                              | No worker running, or API and worker use a different `REDIS_URL`                      |
| Warning: "Eviction policy is allkeys-lru. It should be noeviction"       | Set Redis `maxmemory-policy noeviction`                                               |
| A job runs twice                                                         | Normal after a crash or stall (delivery is at least once): make processors idempotent |

More cases: `.claude/skills/bullmq-integration/references/troubleshooting.md`.

## Production

- Run the worker as its own service from the same image: `node --import ./dist/instrument.js dist/worker.js`
  (`pnpm start:worker` after `pnpm build`).
- Redis must be private, authenticated, TLS (`rediss://`), and use `maxmemory-policy noeviction`.
- Give the worker a stop grace period longer than your longest job, and raise `SHUTDOWN_TIMEOUT_MS` to match, or
  running jobs are killed and retried on deploy.
- Make processors idempotent, keep job data small and free of secrets.
- Operations guide: `.claude/skills/bullmq-integration/references/operations.md`. Checklist:
  `.claude/skills/bullmq-integration/references/best-practices.md`.

## Adding your own job

Processors are plain functions, so they run on either driver. The steps (job name, processor, handler
registration, enqueue from a service, schedule, test) are in `.claude/skills/bullmq-integration/SKILL.md` under
"Adding a job".

## Behaviour differences from in-process

Job state and results live in Redis, so status polling works from any API instance. `JOB_DEFAULTS` retention
(`removeOnComplete`, `removeOnFail`) applies. Schedules are handled by BullMQ (full cron syntax) instead of the
built-in 5-field UTC matcher.

## Roll back

```bash
rm src/jobs/bullmq-queue.ts src/jobs/bullmq-workers.ts src/worker.ts tests/integration/bullmq-jobs.test.ts
pnpm remove bullmq
```

Remove the two worker scripts from `package.json`, the `worker` service from `docker-compose.yml`, and set
`QUEUE_DRIVER=inprocess`. Jobs still waiting in Redis are not migrated: let them drain first, or accept losing
them.

## In CI

The `bullmq-integration` job in `.github/workflows/ci.yml` installs both integrations into a clean checkout against
a Redis service container, runs the end-to-end test and checks that the worker starts.
