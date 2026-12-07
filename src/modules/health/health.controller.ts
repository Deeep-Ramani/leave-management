import type { Request, Response } from 'express';
import { isDatabaseHealthy } from '../../config/database.js';
import { isRedisHealthy } from '../../config/redis-lifecycle.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { messages } from '../../common/constants/messages.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { sendResponse } from '../../common/utils/send-response.js';

/** Liveness: the process is up. Used by the Docker HEALTHCHECK — never touches dependencies. */
export const live = (_req: Request, res: Response): void => {
  sendResponse.ok(
    res,
    { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) },
    messages.HEALTHY,
  );
};

/** Readiness: dependencies are reachable, so the load balancer may send traffic. */
export const ready = async (_req: Request, res: Response): Promise<void> => {
  // `redis` is null (reported as "disabled") when nothing uses Redis.
  const [postgres, redis] = await Promise.all([isDatabaseHealthy(), isRedisHealthy()]);
  const isReady = postgres && redis !== false;
  const data = {
    status: isReady ? 'ok' : 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    postgres: postgres ? 'connected' : 'disconnected',
    redis: redis === null ? 'disabled' : redis ? 'connected' : 'disconnected',
  };

  if (isReady) {
    sendResponse.ok(res, data, messages.HEALTHY);
  } else {
    sendResponse.fail(res, HTTP_STATUS.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE, data);
  }
};
