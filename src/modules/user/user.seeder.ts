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
  /** Email of this person's line manager: the one who approves their leave. */
  managerEmail?: string;
}

/**
 * A small org with a real reporting line, so every leave scenario can be tried:
 *   Diana (director) → Mona (ENG manager) → Eddie, Priya, Arjun
 *                    → Paul (PRD manager) → Nina
 *   Ada (HR/Admin) configures leave, sees everyone, approves nothing.
 */
const USERS: SeedUserDefinition[] = [
  { name: 'Ada Admin', email: 'admin@bopl.dev', roleName: 'admin', departmentCode: 'HR' },
  { name: 'Diana Director', email: 'director@bopl.dev', roleName: 'manager' },
  {
    name: 'Mona Manager',
    email: 'manager@bopl.dev',
    roleName: 'manager',
    departmentCode: 'ENG',
    managerEmail: 'director@bopl.dev',
  },
  {
    name: 'Paul Product',
    email: 'paul@bopl.dev',
    roleName: 'manager',
    departmentCode: 'PRD',
    managerEmail: 'director@bopl.dev',
  },
  {
    name: 'Eddie Employee',
    email: 'employee@bopl.dev',
    roleName: 'employee',
    departmentCode: 'ENG',
    managerEmail: 'manager@bopl.dev',
  },
  {
    name: 'Priya Shah',
    email: 'priya@bopl.dev',
    roleName: 'employee',
    departmentCode: 'ENG',
    managerEmail: 'manager@bopl.dev',
  },
  {
    name: 'Arjun Mehta',
    email: 'arjun@bopl.dev',
    roleName: 'employee',
    departmentCode: 'ENG',
    managerEmail: 'manager@bopl.dev',
  },
  {
    name: 'Nina Patel',
    email: 'nina@bopl.dev',
    roleName: 'employee',
    departmentCode: 'PRD',
    managerEmail: 'paul@bopl.dev',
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

  // Second pass: a manager must exist before anyone can point at them.
  for (const def of USERS) {
    const managerId = def.managerEmail ? requireId(ids, def.managerEmail) : null;
    await prisma.user.update({ where: { id: requireId(ids, def.email) }, data: { managerId } });
  }

  return ids;
};
