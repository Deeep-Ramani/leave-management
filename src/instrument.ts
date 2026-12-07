/**
 * Sentry init. Loaded with `node --import ./dist/instrument.js` (see package.json
 * scripts / Dockerfile) so it runs before any other module, as Sentry requires for ESM.
 *
 * Free-tier friendly by design:
 *  - only active when SENTRY_DSN is set AND NODE_ENV=production
 *  - no performance tracing unless SENTRY_TRACES_SAMPLE_RATE > 0
 *  - nothing is captured automatically from Express — errors are reported explicitly
 *    by utils/error-reporter.ts, and only for 5xx / failed jobs / crashes (never 4xx)
 */
import * as Sentry from '@sentry/node';
import { env } from './config/env.js';

if (env.SENTRY_DSN && env.NODE_ENV === 'production') {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
  });
}
