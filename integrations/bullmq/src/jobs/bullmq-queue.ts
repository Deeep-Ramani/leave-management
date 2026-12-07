import { Queue } from 'bullmq';
import { JOB_DEFAULTS } from '../common/constants/app.constants.js';
import { getRedis } from '../config/redis.js';
import type { JobQueue, JobSchedule, JobStatus } from './job-queue.interface.js';

/**
 * Queues = named lists of jobs stored in Redis. The API *adds* jobs (fast, returns immediately);
 * the worker process (src/worker.ts) *processes* them in the background.
 */
class BullmqQueue<TData> implements JobQueue<TData> {
  private readonly queue: Queue;

  constructor(readonly name: string) {
    this.queue = new Queue(name, { connection: getRedis(), defaultJobOptions: JOB_DEFAULTS });
  }

  async add(jobName: string, data: TData): Promise<{ jobId: string }> {
    const job = await this.queue.add(jobName, data);
    return { jobId: String(job.id) };
  }

  async getStatus(jobId: string): Promise<JobStatus | null> {
    const job = await this.queue.getJob(jobId);
    if (!job) return null;
    return {
      jobId: String(job.id),
      state: await job.getState(),
      result: (job.returnvalue as unknown) ?? null,
      failedReason: job.failedReason || null,
      attemptsMade: job.attemptsMade,
      createdAt: new Date(job.timestamp).toISOString(),
      finishedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
    };
  }

  async schedule(schedule: JobSchedule<TData>): Promise<void> {
    await this.queue.upsertJobScheduler(
      schedule.id,
      { pattern: schedule.pattern, tz: 'UTC' },
      { name: schedule.jobName, data: schedule.data },
    );
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

/** Loaded by jobs/index.ts when QUEUE_DRIVER=bullmq. */
export const createBullmqQueue = <TData>(name: string): JobQueue<TData> =>
  new BullmqQueue<TData>(name);
