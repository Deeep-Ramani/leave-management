import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { seedDepartments } from '../../modules/department/department.seeder.js';
import { seedHolidays, seedLeaveDemo, seedLeaveTypes } from '../../modules/leave/leave.seeder.js';
import { seedRoles } from '../../modules/role/role.seeder.js';
import { seedUsers } from '../../modules/user/user.seeder.js';

/**
 * Demo data for local development (`pnpm seed`). Refuses to run in production:
 * it creates well-known accounts (admin@bopl.dev / SEED_USER_PASSWORD).
 * Roles alone are safe to seed anywhere — call `seedRoles()` from a migration script if needed.
 */
const run = async (): Promise<void> => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo data with NODE_ENV=production');
  }

  await connectDatabase();

  logger.info('Seeding roles...');
  const roleIds = await seedRoles();

  logger.info('Seeding departments...');
  const departmentIds = await seedDepartments();

  logger.info('Seeding users...');
  const userIds = await seedUsers(roleIds, departmentIds);

  logger.info('Seeding leave types, holidays, balances and demo requests...');
  const leaveTypeIds = await seedLeaveTypes();
  await seedHolidays();
  await seedLeaveDemo(userIds, leaveTypeIds);

  logger.info('Seed complete.');
};

run()
  .then(() => disconnectDatabase())
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    logger.error('Seeding failed', { err });
    disconnectDatabase()
      .catch(() => undefined)
      .finally(() => process.exit(1));
  });
