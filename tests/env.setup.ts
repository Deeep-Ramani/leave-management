import { existsSync } from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';

if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `Unsafe test execution blocked: NODE_ENV must be "test", received "${process.env.NODE_ENV ?? 'undefined'}".`,
  );
}

// Loaded before src/config/env.ts, so .env.test wins over .env (existing vars are never overwritten).
const envTestPath = path.resolve(import.meta.dirname, '../.env.test');
if (existsSync(envTestPath)) {
  process.loadEnvFile(envTestPath);
}
