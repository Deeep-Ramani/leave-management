import type { RoleName } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { hashPassword } from '../../common/utils/password.js';
import { requireId } from '../../database/seeders/seed-utils.js';

interface SeedUserDefinition {
  name: string;
  email: string;
  roleName: RoleName;
  departmentCode?: string;
}

const USERS: SeedUserDefinition[] = [
  { name: 'Ada Admin', email: 'admin@bopl.dev', roleName: 'admin' },
  {
    name: 'Mona Manager',
    email: 'manager@bopl.dev',

    roleName: 'manager',
    departmentCode: 'ENG',
  },
  {
    name: 'Eddie Employee',
    email: 'employee@bopl.dev',

    roleName: 'employee',
    departmentCode: 'ENG',
  },
];

/**
 * Idempotent — safe to run on every deploy. Re-running never resets an
 * existing user's password (the upsert's `update` branch deliberately
 * excludes it), so a real deployment changing the admin password later
 * won't have it silently reverted. Returns { email: userId }.
 */
export const seedUsers = async (
  roleIds: Record<RoleName, string>,
  departmentIds: Record<string, string>,
): Promise<Record<string, string>> => {
  const ids: Record<string, string> = {};

  for (const def of USERS) {
    const departmentId = def.departmentCode ? requireId(departmentIds, def.departmentCode) : null;

    const user = await prisma.user.upsert({
      where: { email: def.email },
      update: { name: def.name, roleId: roleIds[def.roleName], departmentId, isActive: true },
      create: {
        name: def.name,
        email: def.email,
        password: await hashPassword(env.SEED_USER_PASSWORD),
        roleId: roleIds[def.roleName],
        departmentId,
        isActive: true,
      },
    });
    ids[def.email] = user.id;
  }

  return ids;
};
