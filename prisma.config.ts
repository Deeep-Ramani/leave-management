import { existsSync } from 'node:fs';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 no longer reads .env by itself. Real environment variables (CI, Docker) win.
// `pnpm test:migrate` sets NODE_ENV=test to target the test database from .env.test.
const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

// Prisma 7 reads the connection string from here instead of schema.prisma.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/database/seeders/index.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
