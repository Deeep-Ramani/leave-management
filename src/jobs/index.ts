import { env } from '../config/env.js';
import { JOB_HANDLERS } from './handlers.js';
import { InProcessQueue } from './in-process-queue.js';
import { QUEUE_NAMES, type QueueJobData, type QueueName } from './job-definitions.js';
import type { JobQueue } from './job-queue.interface.js';

type Queues = { [Q in QueueName]: JobQueue<QueueJobData[Q]> };

interface BullmqAdapter {
  createBullmqQueue<TData>(name: string): JobQueue<TData>;
}

const loadBullmqAdapter = async (): Promise<BullmqAdapter> => {
  // The BullMQ adapter is an optional integration (integrations/bullmq). The specifier is a variable
  // so the core build neither type-checks it nor resolves bullmq/ioredis unless QUEUE_DRIVER=bullmq.
  const specifier = './bullmq-queue.js';
  try {
    return (await import(specifier)) as BullmqAdapter;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code?.startsWith('ERR_MODULE_NOT_FOUND')) {
      throw new Error(
        'QUEUE_DRIVER=bullmq but the BullMQ integration is not installed. ' +
          'Follow integrations/bullmq/README.md (it also needs the Redis integration).',
        { cause: error },
      );
    }
    throw error;
  }
};

/** The only place that knows which job backend is in use (QUEUE_DRIVER). */
const createQueues = async (): Promise<Queues> => {
  if (env.QUEUE_DRIVER === 'bullmq') {
    const { createBullmqQueue } = await loadBullmqAdapter();
    return {
      [QUEUE_NAMES.MAINTENANCE]: createBullmqQueue(QUEUE_NAMES.MAINTENANCE),
    };
  }
  return {
    [QUEUE_NAMES.MAINTENANCE]: new InProcessQueue(
      QUEUE_NAMES.MAINTENANCE,
      JOB_HANDLERS.maintenance,
    ),
  };
};

const queues = await createQueues();

export const getQueue = <Q extends QueueName>(name: Q): JobQueue<QueueJobData[Q]> => queues[name];

export const closeJobs = async (): Promise<void> => {
  await Promise.all(Object.values(queues).map(queue => queue.close()));
};

export type {
  JobContext,
  JobHandler,
  JobQueue,
  JobSchedule,
  JobStatus,
} from './job-queue.interface.js';
