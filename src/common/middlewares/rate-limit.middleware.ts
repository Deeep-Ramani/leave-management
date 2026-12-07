import type { Request, Response } from 'express';
import { rateLimit, type Store } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { RATE_LIMIT_WINDOW_MS } from '../constants/app.constants.js';
import { HTTP_STATUS } from '../constants/http-status.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import { sendResponse } from '../utils/send-response.js';

/**
 * RATE_LIMIT_STORE=redis (optional Redis integration) keeps the counters in Redis, so limits are
 * shared by every API instance behind the load balancer. Otherwise (and in tests) the in-memory
 * store is used, which is fine for a single server.
 */
const useRedisStore = env.RATE_LIMIT_STORE === 'redis' && env.NODE_ENV !== 'test';

const createStore = async (prefix: string): Promise<Store | undefined> => {
  if (!useRedisStore) return undefined;
  // The specifier is a variable so the core build neither type-checks it nor resolves
  // rate-limit-redis/ioredis unless RATE_LIMIT_STORE=redis (integrations/redis).
  const specifier = './redis-rate-limit-store.js';
  try {
    const module = (await import(specifier)) as {
      createRedisRateLimitStore(prefix: string): Store;
    };
    return module.createRedisRateLimitStore(prefix);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code?.startsWith('ERR_MODULE_NOT_FOUND')) {
      throw new Error(
        'RATE_LIMIT_STORE=redis but the Redis integration is not installed. ' +
          'Follow integrations/redis/README.md.',
        { cause: error },
      );
    }
    throw error;
  }
};

const tooManyRequests = (_req: Request, res: Response): void => {
  sendResponse.fail(res, HTTP_STATUS.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS);
};

export const globalRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: await createStore('rl:global:'),
  handler: tooManyRequests,
});

/** Stricter limit for register/login/refresh — slows down credential stuffing. */
export const authRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: await createStore('rl:auth:'),
  handler: tooManyRequests,
});
