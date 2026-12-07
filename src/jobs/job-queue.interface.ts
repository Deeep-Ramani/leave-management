/**
 * The background-job port. Services, controllers and processors depend only on this;
 * the concrete backend (in-process, BullMQ) is chosen in jobs/index.ts by QUEUE_DRIVER.
 */

export type JobState =
  | 'waiting'
  | 'active'
  | 'completed'
  | 'failed'
  | 'delayed'
  | 'prioritized'
  | 'waiting-children'
  | 'unknown';

export interface JobStatus {
  jobId: string;
  state: JobState;
  result: unknown;
  failedReason: string | null;
  attemptsMade: number;
  createdAt: string;
  finishedAt: string | null;
}

/** What a processor receives. Independent of any queue library. */
export interface JobContext<TData = unknown> {
  id: string;
  name: string;
  data: TData;
}

/** A plain async function. Its return value becomes the job result; throwing fails (and retries) the job. */
export type JobHandler<TData = unknown> = (job: JobContext<TData>) => Promise<unknown>;

/** A repeating job. `pattern` is a 5-field cron expression evaluated in UTC. */
export interface JobSchedule<TData = unknown> {
  id: string;
  pattern: string;
  jobName: string;
  data?: TData;
}

export interface JobQueue<TData = unknown> {
  readonly name: string;
  /** Adds a job and returns immediately. */
  add(jobName: string, data: TData): Promise<{ jobId: string }>;
  /** `null` when the job is unknown (or already removed). */
  getStatus(jobId: string): Promise<JobStatus | null>;
  /** Creates or replaces a repeating job. Safe to call on every start. */
  schedule(schedule: JobSchedule<TData>): Promise<void>;
  close(): Promise<void>;
}
