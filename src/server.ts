import type { Server } from 'node:http';
import { app } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeRedisIfUsed } from './config/redis-lifecycle.js';
import { closeJobs } from './jobs/index.js';
import { registerSchedules } from './jobs/schedules.js';
import { flushErrorReporter, reportError } from './common/utils/error-reporter.js';
import { registerProcessHandlers } from './common/utils/graceful-shutdown.js';

/**
 * API process entry. With QUEUE_DRIVER=inprocess jobs run in this process; with QUEUE_DRIVER=bullmq
 * they run in a separate worker process (integrations/bullmq: src/worker.ts).
 */
let server: Server | undefined;

const start = async (): Promise<void> => {
  await connectDatabase();
  // With BullMQ the worker process registers the schedules (once, stored in Redis).
  if (env.QUEUE_DRIVER === 'inprocess') await registerSchedules();

  server = app.listen(env.PORT, () => {
    logger.info(`API listening on port ${String(env.PORT)} (${env.NODE_ENV})`);
  });
};

registerProcessHandlers('api', async () => {
  // Stop accepting new connections and wait for in-flight requests, then close dependencies.
  await new Promise<void>(resolve => {
    if (server) server.close(() => resolve());
    else resolve();
  });
  await closeJobs();
  await closeRedisIfUsed();
  await disconnectDatabase();
});

start().catch(async (err: unknown) => {
  logger.error('API failed to start', { err });
  reportError(err);
  await flushErrorReporter();
  process.exit(1);
});
