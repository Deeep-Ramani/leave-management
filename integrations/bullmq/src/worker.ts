import type { Job, Worker } from 'bullmq';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeRedis } from './config/redis.js';
import { closeJobs } from './jobs/index.js';
import { createWorkers } from './jobs/bullmq-workers.js';
import { registerSchedules } from './jobs/schedules.js';
import { flushErrorReporter, reportError } from './common/utils/error-reporter.js';
import { registerProcessHandlers } from './common/utils/graceful-shutdown.js';

/**
 * Background worker process entry (`pnpm dev:worker` / `pnpm start:worker`).
 * Runs separately from the API so slow jobs never block HTTP requests, and each
 * side can be scaled on its own.
 */
if (env.QUEUE_DRIVER !== 'bullmq') {
  logger.error(
    'QUEUE_DRIVER is not "bullmq": jobs run inside the API process, so there is no worker to start.',
  );
  process.exit(1);
}

const workers: Worker[] = [];

/** Same logging/reporting for every worker. Sentry gets a job only when its LAST retry fails. */
const observe = (worker: Worker): Worker => {
  worker.on('completed', (job: Job) => {
    logger.info(`Job completed: ${worker.name}/${job.name}`, { jobId: job.id });
  });
  worker.on('failed', (job: Job | undefined, err: Error) => {
    const attempts = job?.opts.attempts ?? 1;
    const isFinalAttempt = !job || job.attemptsMade >= attempts;
    logger.error(`Job failed: ${worker.name}/${job?.name ?? 'unknown'}`, {
      err,
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
      willRetry: !isFinalAttempt,
    });
    if (isFinalAttempt) {
      reportError(err, { queue: worker.name, jobName: job?.name, jobId: job?.id });
    }
  });
  worker.on('error', err => logger.error(`Worker error: ${worker.name}`, { err }));
  return worker;
};

const start = async (): Promise<void> => {
  await connectDatabase();

  workers.push(...createWorkers().map(observe));
  await registerSchedules();

  logger.info('Worker started', { queues: workers.map(worker => worker.name) });
};

registerProcessHandlers('worker', async () => {
  // close() waits for the jobs currently running to finish.
  await Promise.all(workers.map(worker => worker.close()));
  await closeJobs();
  await closeRedis();
  await disconnectDatabase();
});

start().catch(async (err: unknown) => {
  logger.error('Worker failed to start', { err });
  reportError(err);
  await flushErrorReporter();
  process.exit(1);
});
