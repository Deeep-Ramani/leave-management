import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { JOB_DEFAULTS } from '../common/constants/app.constants.js';
import { reportError } from '../common/utils/error-reporter.js';
import { logger } from '../config/logger.js';
import { isValidCron, matchesCron } from './cron.js';
import type {
  JobHandler,
  JobQueue,
  JobSchedule,
  JobState,
  JobStatus,
} from './job-queue.interface.js';

interface JobRecord<TData> {
  id: string;
  name: string;
  data: TData;
  state: JobState;
  attemptsMade: number;
  result: unknown;
  failedReason: string | null;
  createdAt: number;
  finishedAt: number | null;
}

export interface InProcessQueueOptions {
  attempts?: number;
  /** Base delay of the exponential retry backoff. */
  backoffMs?: number;
}

/** How many job records are kept in memory. Oldest finished jobs are dropped first. */
const MAX_RETAINED_JOBS = JOB_DEFAULTS.removeOnComplete.count;
/** Checked twice a minute and de-duplicated per minute, so timer jitter never skips a tick. */
const SCHEDULER_TICK_MS = 30_000;

/**
 * Default job backend: runs the handler inside the API process. No Redis and no worker needed.
 * Jobs and their results live in memory, so they are lost on restart and not shared between
 * instances. Use the BullMQ integration (QUEUE_DRIVER=bullmq) for durable, multi-instance jobs.
 */
export class InProcessQueue<TData> implements JobQueue<TData> {
  private readonly jobs = new Map<string, JobRecord<TData>>();
  private readonly running = new Set<Promise<void>>();
  private readonly schedules = new Map<string, JobSchedule<TData>>();
  private readonly lastFired = new Map<string, string>();
  private readonly abort = new AbortController();
  private readonly attempts: number;
  private readonly backoffMs: number;
  private ticker: NodeJS.Timeout | undefined;

  constructor(
    readonly name: string,
    private readonly handler: JobHandler<TData>,
    options: InProcessQueueOptions = {},
  ) {
    this.attempts = options.attempts ?? JOB_DEFAULTS.attempts;
    this.backoffMs = options.backoffMs ?? JOB_DEFAULTS.backoff.delay;
  }

  add(jobName: string, data: TData): Promise<{ jobId: string }> {
    const job: JobRecord<TData> = {
      id: randomUUID(),
      name: jobName,
      data,
      state: 'waiting',
      attemptsMade: 0,
      result: null,
      failedReason: null,
      createdAt: Date.now(),
      finishedAt: null,
    };
    this.jobs.set(job.id, job);
    this.trim();

    // Starts on the next tick, so add() returns before the handler runs (same as a real queue).
    const run = new Promise<void>(resolve => setImmediate(resolve))
      .then(() => this.process(job))
      .finally(() => this.running.delete(run));
    this.running.add(run);

    return Promise.resolve({ jobId: job.id });
  }

  getStatus(jobId: string): Promise<JobStatus | null> {
    const job = this.jobs.get(jobId);
    if (!job) return Promise.resolve(null);
    return Promise.resolve({
      jobId: job.id,
      state: job.state,
      result: job.result,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      createdAt: new Date(job.createdAt).toISOString(),
      finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
    });
  }

  schedule(schedule: JobSchedule<TData>): Promise<void> {
    if (!isValidCron(schedule.pattern)) {
      return Promise.reject(new Error(`Unsupported cron pattern "${schedule.pattern}"`));
    }
    this.schedules.set(schedule.id, schedule);
    if (!this.ticker) {
      this.ticker = setInterval(() => void this.runDueSchedules(new Date()), SCHEDULER_TICK_MS);
      this.ticker.unref();
    }
    return Promise.resolve();
  }

  /** Enqueues every schedule that matches `now` (UTC minute) and has not already fired this minute. */
  async runDueSchedules(now: Date): Promise<void> {
    const minuteKey = now.toISOString().slice(0, 16);
    for (const schedule of this.schedules.values()) {
      if (this.lastFired.get(schedule.id) === minuteKey) continue;
      if (!matchesCron(schedule.pattern, now)) continue;
      this.lastFired.set(schedule.id, minuteKey);
      await this.add(schedule.jobName, schedule.data as TData);
    }
  }

  /** Stops the scheduler, cancels pending retries and waits for jobs that are running right now. */
  async close(): Promise<void> {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = undefined;
    this.abort.abort();
    await Promise.allSettled([...this.running]);
  }

  private async process(job: JobRecord<TData>): Promise<void> {
    while (!this.abort.signal.aborted) {
      job.state = 'active';
      job.attemptsMade += 1;
      try {
        job.result = (await this.handler({ id: job.id, name: job.name, data: job.data })) ?? null;
        job.state = 'completed';
        job.finishedAt = Date.now();
        logger.info(`Job completed: ${this.name}/${job.name}`, { jobId: job.id });
        return;
      } catch (err) {
        const willRetry = job.attemptsMade < this.attempts && !this.abort.signal.aborted;
        logger.error(`Job failed: ${this.name}/${job.name}`, {
          err,
          jobId: job.id,
          attemptsMade: job.attemptsMade,
          willRetry,
        });
        if (!willRetry) {
          job.state = 'failed';
          job.failedReason = err instanceof Error ? err.message : String(err);
          job.finishedAt = Date.now();
          // Sentry gets a job only when its last attempt fails.
          reportError(err, { queue: this.name, jobName: job.name, jobId: job.id });
          return;
        }
        job.state = 'delayed';
        const delay = this.backoffMs * 2 ** (job.attemptsMade - 1);
        try {
          await sleep(delay, undefined, { signal: this.abort.signal, ref: false });
        } catch {
          return; // closing: the retry is dropped (in-memory jobs do not survive a shutdown)
        }
      }
    }
  }

  private trim(): void {
    if (this.jobs.size <= MAX_RETAINED_JOBS) return;
    for (const [id, job] of this.jobs) {
      if (this.jobs.size <= MAX_RETAINED_JOBS) return;
      if (job.finishedAt !== null) this.jobs.delete(id);
    }
  }
}
