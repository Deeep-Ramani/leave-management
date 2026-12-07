import { existsSync } from 'node:fs';
import { z } from 'zod';

// Node's built-in .env loader (replaces dotenv). Variables already set in the
// real environment (Docker, CI, tests/env.setup.ts) are never overwritten.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

/** `"true"` / `"false"` env strings → boolean. */
const booleanFlag = (defaultValue: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform(value => value === 'true');

/** Treats an empty `KEY=` line the same as an unset variable. */
const optionalString = z
  .string()
  .optional()
  .transform(value => value || undefined);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5200),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    /**
     * Background job backend.
     * inprocess -> jobs run inside the API process (no Redis, no worker). Not durable, single instance.
     * bullmq    -> BullMQ + a separate worker process; needs the bullmq AND redis integrations.
     */
    QUEUE_DRIVER: z.enum(['inprocess', 'bullmq']).default('inprocess'),
    /**
     * Where rate-limit counters live.
     * memory -> in this process (fine for one server).
     * redis  -> shared by every API instance; needs the redis integration.
     */
    RATE_LIMIT_STORE: z.enum(['memory', 'redis']).default('memory'),
    /** Required when RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq; ignored otherwise. */
    REDIS_URL: optionalString,

    // At least 32 characters — short HMAC secrets can be brute-forced offline from any token.
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
    JWT_ISSUER: z.string().min(1).default('bopl-api'),
    JWT_AUDIENCE: z.string().min(1).default('bopl-client'),
    /** Refresh tokens are random strings stored (hashed) in the DB, valid for this many days. */
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

    /**
     * true  -> logging in on a new device signs out every other device.
     * false -> multiple devices can stay signed in at the same time.
     */
    SINGLE_DEVICE_LOGIN: booleanFlag('false'),

    /** Comma-separated list, e.g. `http://localhost:5173,https://app.example.com`. */
    CORS_ORIGIN: z
      .string()
      .min(1, 'CORS_ORIGIN is required')
      .transform(value => value.split(',').map(origin => origin.trim())),

    SMTP_HOST: z.string().min(1, 'SMTP_HOST is required'),
    SMTP_PORT: z.coerce.number().int().positive(),
    SMTP_USER: z.string().min(1, 'SMTP_USER is required'),
    SMTP_PASSWORD: z.string().min(1, 'SMTP_PASSWORD is required'),
    EMAIL_FROM: z.email('EMAIL_FROM must be a valid email address'),

    /**
     * File storage backend.
     * local -> files go to LOCAL_UPLOAD_DIR and are served only through the authenticated GET /api/v1/files/content/<key> route.
     * s3    -> AWS S3 adapter; requires the CLOUD_STORAGE_* variables below.
     */
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    LOCAL_UPLOAD_DIR: z.string().min(1).default('uploads'),
    /** Public base URL of this API; used to build file URLs for the local driver. Defaults to http://localhost:PORT. */
    APP_URL: optionalString,

    /**
     * Only used when STORAGE_DRIVER=s3. BUCKET and REGION are required; ACCESS_KEY/SECRET_KEY must be
     * set together, or both left empty to use the default AWS credential chain (IAM role etc.).
     * ENDPOINT is for S3-compatible services (MinIO, R2).
     */
    CLOUD_STORAGE_BUCKET: optionalString,
    CLOUD_STORAGE_REGION: optionalString,
    CLOUD_STORAGE_ACCESS_KEY: optionalString,
    CLOUD_STORAGE_SECRET_KEY: optionalString,
    CLOUD_STORAGE_ENDPOINT: optionalString,

    /** Sentry runs only when this is set AND NODE_ENV=production. */
    SENTRY_DSN: optionalString,
    /** 0 = no performance tracing (keeps the Sentry free tier for errors). 0.1 = 10% of requests. */
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),

    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('http'),
    LOG_TO_FILE: booleanFlag('true'),
    LOG_DIR: z.string().min(1).default('logs'),

    /** Requests per 15 minutes per IP (all routes / auth routes). */
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

    /** Serves Swagger UI at /docs. Defaults to on everywhere except production. */
    ENABLE_DOCS: z.enum(['true', 'false']).optional(),

    /** Number of reverse-proxy hops in front of the app (Express `trust proxy`). */
    TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),

    /** Password for the demo users created by `pnpm seed` (dev/test only). */
    SEED_USER_PASSWORD: z.string().min(8).default('Passw0rd!'),
  })
  .superRefine((data, ctx) => {
    // Example values from .env.example are public: refuse to start a real deployment with them.
    if (data.NODE_ENV === 'production') {
      const placeholders = [
        ['JWT_ACCESS_SECRET', data.JWT_ACCESS_SECRET],
        ['SMTP_PASSWORD', data.SMTP_PASSWORD],
      ] as const;
      for (const [key, value] of placeholders) {
        if (/change-?me/i.test(value)) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} still has the placeholder value from .env.example. Set a real value.`,
          });
        }
      }
    }
    if ((data.RATE_LIMIT_STORE === 'redis' || data.QUEUE_DRIVER === 'bullmq') && !data.REDIS_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'REDIS_URL is required when RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq',
      });
    }
    if (data.STORAGE_DRIVER !== 's3') return;
    if (!data.CLOUD_STORAGE_ACCESS_KEY !== !data.CLOUD_STORAGE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLOUD_STORAGE_SECRET_KEY'],
        message: 'CLOUD_STORAGE_ACCESS_KEY and CLOUD_STORAGE_SECRET_KEY must be set together',
      });
    }
    for (const key of ['CLOUD_STORAGE_BUCKET', 'CLOUD_STORAGE_REGION'] as const) {
      if (!data[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when STORAGE_DRIVER=s3`,
        });
      }
    }
  })
  .transform(data => ({
    ...data,
    /** True when anything needs Redis; readiness and shutdown only touch Redis then. */
    REDIS_IN_USE: data.RATE_LIMIT_STORE === 'redis' || data.QUEUE_DRIVER === 'bullmq',
    APP_URL: (data.APP_URL ?? `http://localhost:${data.PORT}`).replace(/\/+$/, ''),
    ENABLE_DOCS: data.ENABLE_DOCS ? data.ENABLE_DOCS === 'true' : data.NODE_ENV !== 'production',
  }));

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // The logger depends on env, so this one message goes straight to stderr.
  process.stderr.write(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}\n`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
