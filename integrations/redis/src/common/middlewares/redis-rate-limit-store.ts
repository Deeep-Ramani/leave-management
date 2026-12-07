import type { Store } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedis } from '../../config/redis.js';

/** Rate-limit counters in Redis, shared by every API instance. Loaded by rate-limit.middleware.ts. */
export const createRedisRateLimitStore = (prefix: string): Store =>
  new RedisStore({
    prefix,
    sendCommand: (command: string, ...args: string[]) =>
      getRedis().call(command, ...args) as Promise<number>,
  });
