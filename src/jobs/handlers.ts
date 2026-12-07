import { QUEUE_NAMES, type QueueJobData, type QueueName } from './job-definitions.js';
import type { JobHandler } from './job-queue.interface.js';
import { processMaintenanceJob } from './maintenance.processor.js';

/** Which processor handles each queue. Add a queue here, in job-definitions.ts and in index.ts. */
export const JOB_HANDLERS: { [Q in QueueName]: JobHandler<QueueJobData[Q]> } = {
  [QUEUE_NAMES.MAINTENANCE]: processMaintenanceJob,
};
