import * as Sentry from '@sentry/node';
import { getRequestContext } from './request-context.js';

/**
 * The only place (besides instrument.ts) that talks to Sentry. Swap the error
 * tracking vendor here and nothing else changes. A no-op when Sentry is not initialized.
 *
 * Call it only for real failures: 5xx (done by sendResponse.error), failed jobs, crashes.
 */
export const reportError = (error: unknown, details?: Record<string, unknown>): void => {
  Sentry.withScope(scope => {
    const context = getRequestContext();
    if (context) {
      scope.setTag('requestId', context.requestId);
      if (context.userId) scope.setUser({ id: context.userId });
    }
    if (details) scope.setContext('details', details);
    Sentry.captureException(error);
  });
};

/** Waits for queued events to be sent — call before process.exit(). */
export const flushErrorReporter = async (timeoutMs = 2_000): Promise<void> => {
  await Sentry.flush(timeoutMs);
};
