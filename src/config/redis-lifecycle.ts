import { env } from './env.js';

/** What core needs from the optional Redis integration (src/config/redis.ts, see integrations/redis). */
interface RedisModule {
  isRedisHealthy(): Promise<boolean>;
  closeRedis(): Promise<void>;
}

const loadRedis = async (): Promise<RedisModule> => {
  // The specifier is a variable so the core build neither type-checks it nor resolves ioredis
  // unless Redis is actually used (RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq).
  const specifier = './redis.js';
  try {
    return (await import(specifier)) as RedisModule;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code?.startsWith('ERR_MODULE_NOT_FOUND')) {
      throw new Error(
        'Redis is required (RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq) but the Redis integration ' +
          'is not installed. Follow integrations/redis/README.md.',
        { cause: error },
      );
    }
    throw error;
  }
};

/** `null` when nothing uses Redis, so readiness does not depend on it. */
export const isRedisHealthy = async (): Promise<boolean | null> =>
  env.REDIS_IN_USE ? (await loadRedis()).isRedisHealthy() : null;

/** No-op when nothing uses Redis. */
export const closeRedisIfUsed = async (): Promise<void> => {
  if (env.REDIS_IN_USE) await (await loadRedis()).closeRedis();
};
