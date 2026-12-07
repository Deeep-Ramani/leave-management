import { logger } from '../../config/logger.js';
import { SHUTDOWN_TIMEOUT_MS } from '../constants/app.constants.js';
import { flushErrorReporter, reportError } from './error-reporter.js';

/**
 * Shared by server.ts and worker.ts:
 *  - SIGTERM/SIGINT (Docker stop, Ctrl+C) → run `cleanup` (close HTTP/workers, DB, Redis),
 *    force-exit if it takes longer than SHUTDOWN_TIMEOUT_MS
 *  - unhandledRejection/uncaughtException → log + report to Sentry + shut down,
 *    because the process may be in a broken state
 */
export const registerProcessHandlers = (name: string, cleanup: () => Promise<void>): void => {
  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode: number): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${name}: ${reason}, shutting down gracefully`);

    const forceExit = setTimeout(() => {
      logger.error(
        `${name}: shutdown timed out after ${String(SHUTDOWN_TIMEOUT_MS)}ms, forcing exit`,
      );
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await cleanup();
    } catch (err) {
      logger.error(`${name}: error during shutdown`, { err });
      exitCode = 1;
    }
    await flushErrorReporter();
    process.exit(exitCode);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM received', 0));
  process.on('SIGINT', () => void shutdown('SIGINT received', 0));

  process.on('unhandledRejection', reason => {
    logger.error(`${name}: unhandled promise rejection`, { err: reason });
    reportError(reason);
    void shutdown('unhandled rejection', 1);
  });

  process.on('uncaughtException', err => {
    logger.error(`${name}: uncaught exception`, { err });
    reportError(err);
    void shutdown('uncaught exception', 1);
  });
};
