import { RoleName } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { type Permission, PERMISSIONS } from '../../common/constants/permissions.js';

const ROLE_DEFINITIONS: Record<RoleName, { description: string; permissions: Permission[] }> = {
  admin: {
    description:
      'HR/Admin: configures leave types, opens leave years, sees every team. Does not approve leave.',
    permissions: [
      PERMISSIONS.USERS_ALL,
      PERMISSIONS.ROLES_ALL,
      PERMISSIONS.DEPARTMENTS_ALL,
      PERMISSIONS.LEAVE_TYPES_WRITE,
      PERMISSIONS.LEAVE_BALANCES_WRITE,
      PERMISSIONS.CALENDAR_ALL,
    ],
  },
  manager: {
    description: 'Manages their team and approves leave for their direct reports',
    permissions: [
      PERMISSIONS.DEPARTMENTS_READ,
      PERMISSIONS.DEPARTMENTS_WRITE,
      PERMISSIONS.USERS_READ,
      PERMISSIONS.LEAVE_APPROVE,
    ],
  },
  employee: {
    description: 'Standard member — requests leave and sees the team calendar',
    permissions: [PERMISSIONS.DEPARTMENTS_READ],
  },
};

/** Idempotent — safe to run on every deploy. Returns { roleName: roleId }. */
export const seedRoles = async (): Promise<Record<RoleName, string>> => {
  const ids = {} as Record<RoleName, string>;

  for (const name of Object.values(RoleName)) {
    const definition = ROLE_DEFINITIONS[name];
    const role = await prisma.role.upsert({
      where: { name },
      update: { description: definition.description, permissions: definition.permissions },
      create: { name, description: definition.description, permissions: definition.permissions },
    });
    ids[name] = role.id;
  }

  return ids;
};
