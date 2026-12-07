/** Queue and job names plus their payload types. Shared by producers, processors and schedules. */

export const QUEUE_NAMES = {
  MAINTENANCE: 'maintenance',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Job names per queue. A processor switches on these. */
export const MAINTENANCE_JOBS = {
  PURGE_EXPIRED_REFRESH_TOKENS: 'purge-expired-refresh-tokens',
} as const;

/** Payload type per queue. */
export interface QueueJobData {
  [QUEUE_NAMES.MAINTENANCE]: undefined;
}
