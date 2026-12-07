import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { env } from './env.js';
import { logger } from './logger.js';

// Prisma 7 talks to Postgres through the `pg` driver adapter. The optional
// `?schema=` in DATABASE_URL (used to isolate the test schema) is passed through.
const schema = new URL(env.DATABASE_URL).searchParams.get('schema') ?? undefined;
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL }, { schema });

/** Single shared PrismaClient for the whole process — imported by services, seeders and jobs. */
export const prisma = new PrismaClient({
  adapter,
  log: [
    { emit: 'event', level: 'warn' },
    { emit: 'event', level: 'error' },
  ],
});

prisma.$on('warn', event => logger.warn('Prisma warning', { prisma: event.message }));
prisma.$on('error', event => logger.error('Prisma error', { prisma: event.message }));

export const connectDatabase = async (): Promise<void> => {
  await prisma.$connect();
};

export const disconnectDatabase = async (): Promise<void> => {
  await prisma.$disconnect();
};

/** Used by /health/ready — a cheap round trip that proves the connection pool works. */
export const isDatabaseHealthy = async (): Promise<boolean> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    logger.error('Database health check failed', { err });
    return false;
  }
};
