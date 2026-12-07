import { MAINTENANCE_JOBS, QUEUE_NAMES } from './job-definitions.js';
import { getQueue } from './index.js';

/**
 * Repeating jobs, 5-field cron in UTC. Safe to call on every start (they are upserted).
 *  - QUEUE_DRIVER=inprocess: called by the API process (server.ts).
 *  - QUEUE_DRIVER=bullmq:    called by the worker process. The schedule lives in Redis, so it fires
 *    ONCE per tick no matter how many worker instances run (unlike an in-process cron).
 */
export const registerSchedules = async (): Promise<void> => {
  await getQueue(QUEUE_NAMES.MAINTENANCE).schedule({
    id: 'daily-refresh-token-purge',
    pattern: '30 3 * * *',
    jobName: MAINTENANCE_JOBS.PURGE_EXPIRED_REFRESH_TOKENS,
  });
};
