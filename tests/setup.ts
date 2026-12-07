import { after, afterEach, before } from 'node:test';
import { connectDatabase, disconnectDatabase, prisma } from '../src/config/database.js';
import { closeRedisIfUsed } from '../src/config/redis-lifecycle.js';
import { seedRoles } from '../src/modules/role/role.seeder.js';
import { assertTestDatabaseSafety } from './helpers/assertTestDatabaseSafety.js';

before(async () => {
  assertTestDatabaseSafety();

  await connectDatabase();
  // Roles are reference data seeded once per file, not per-test fixtures —
  // registration/user-management depend on them existing, same as in production.
  await seedRoles();
});

afterEach(async () => {
  assertTestDatabaseSafety();
  // Deleted in FK-dependency order (refresh tokens cascade with users). Roles are
  // reference data seeded once above and deliberately left alone.
  // Leave data first: audit events point at users without cascade (an audit row
  // must never vanish because a user was removed in production).
  await prisma.leaveRequestEvent.deleteMany();
  await prisma.leaveRequest.deleteMany();
  await prisma.leaveBalance.deleteMany();
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();
  await prisma.leaveType.deleteMany();
  await prisma.publicHoliday.deleteMany();
});

after(async () => {
  // Imported lazily: a static import here would load the job handlers (and the services behind them)
  // before a test file's mock.module() can replace them.
  const { closeJobs } = await import('../src/jobs/index.js');
  await closeJobs();
  await closeRedisIfUsed();
  await disconnectDatabase();
});
