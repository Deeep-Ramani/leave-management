/**
 * App-wide tunables in one place. Values that differ per environment
 * (rate-limit max, JWT issuer, Redis URL, ...) live in `config/env.ts` instead.
 */

export const BODY_SIZE_LIMIT = '1mb';

export const PAGINATION = {
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const;

export const PASSWORD_RULES = {
  MIN_LENGTH: 8,
  MAX_LENGTH: 128,
} as const;

export const UPLOAD = {
  MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
  MAX_FILES: 5,
  ALLOWED_MIME_TYPES: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
} as const;

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

/** How long graceful shutdown may take before the process is force-killed. */
export const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Role every self-registered user gets. */
export const DEFAULT_ROLE_NAME = 'employee';

/**
 * Default options for every background job: retries, exponential backoff, and how many finished jobs
 * are kept. Used by both drivers; `removeOnComplete`/`removeOnFail` `age` is applied by BullMQ only.
 */
export const JOB_DEFAULTS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { count: 1_000, age: 24 * 60 * 60 },
  removeOnFail: { count: 5_000, age: 7 * 24 * 60 * 60 },
} as const;
