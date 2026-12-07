import { logger } from '../config/logger.js';
import * as authService from '../modules/auth/auth.service.js';
import { MAINTENANCE_JOBS } from './job-definitions.js';
import type { JobContext } from './job-queue.interface.js';

/** Housekeeping jobs (scheduled in jobs/schedules.ts). */
export const processMaintenanceJob = async (job: JobContext<undefined>) => {
  switch (job.name) {
    case MAINTENANCE_JOBS.PURGE_EXPIRED_REFRESH_TOKENS: {
      const deleted = await authService.purgeExpiredRefreshTokens();
      logger.info('Expired refresh tokens purged', { jobId: job.id, deleted });
      return { deleted };
    }
    default:
      throw new Error(`Unknown maintenance job "${job.name}"`);
  }
};
