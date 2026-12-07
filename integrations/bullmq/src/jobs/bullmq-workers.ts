import { type Job, Worker } from 'bullmq';
import { closeRedis, createRedisConnection } from '../config/redis.js';
import { JOB_HANDLERS } from './handlers.js';
import { QUEUE_NAMES, type QueueName } from './job-definitions.js';
import type { JobHandler } from './job-queue.interface.js';

const CONCURRENCY: Record<QueueName, number> = {
  [QUEUE_NAMES.REPORTS]: 2,
  [QUEUE_NAMES.MAINTENANCE]: 1,
};

const createWorker = <TData>(name: QueueName, handler: JobHandler<TData>): Worker => {
  // Workers block on Redis, so each gets its own connection (maxRetriesPerRequest: null is set there).
  const connection = createRedisConnection();
  const worker = new Worker(
    name,
    (job: Job<TData>) => handler({ id: String(job.id), name: job.name, data: job.data }),
    { connection, concurrency: CONCURRENCY[name] },
  );
  // BullMQ never closes a connection it was given, so close it with the worker.
  worker.on('closed', () => void closeRedis(connection));
  return worker;
};

/** One worker per queue. The processors are the same plain functions the in-process driver runs. */
export const createWorkers = (): Worker[] => [
  createWorker(QUEUE_NAMES.REPORTS, JOB_HANDLERS.reports),
  createWorker(QUEUE_NAMES.MAINTENANCE, JOB_HANDLERS.maintenance),
];
