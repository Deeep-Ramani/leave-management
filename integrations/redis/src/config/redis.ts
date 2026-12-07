import { Redis, type RedisOptions } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

/**
 * Creates a Redis connection. `maxRetriesPerRequest: null` is required by BullMQ
 * workers (they block on Redis and must never give up on a command).
 * While Redis is down, ioredis keeps reconnecting; we log once per outage, not per retry.
 */
export const createRedisConnection = (options: RedisOptions = {}): Redis => {
  if (!env.REDIS_URL) throw new Error('REDIS_URL is required to use Redis');
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, ...options });

  let isDown = false;
  connection.on('error', err => {
    if (isDown) return;
    isDown = true;
    logger.error('Redis connection lost — retrying in the background', { err });
  });
  connection.on('ready', () => {
    if (!isDown) return;
    isDown = false;
    logger.info('Redis connection restored');
  });

  return connection;
};

let sharedConnection: Redis | undefined;

/**
 * Shared connection for the API process (rate limiting + adding jobs to queues).
 * Created on first use, so nothing connects to Redis unless something asks for it.
 */
export const getRedis = (): Redis => (sharedConnection ??= createRedisConnection());

/** Graceful close; if Redis is unreachable, drop the connection instead of waiting forever. */
export const closeRedis = async (
  connection: Redis | undefined = sharedConnection,
): Promise<void> => {
  if (!connection) return;
  if (connection === sharedConnection) sharedConnection = undefined;
  if (connection.status === 'ready') {
    await connection.quit();
  } else {
    connection.disconnect();
  }
};

/** Used by /health/ready. */
export const isRedisHealthy = async (): Promise<boolean> => {
  try {
    return (await getRedis().ping()) === 'PONG';
  } catch {
    return false;
  }
};
