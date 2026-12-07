import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { ServiceError } from '../../common/utils/service-error.js';
import { paginationArgs } from '../../common/utils/pagination.js';
import { isPrismaNotFoundError } from '../../common/utils/prisma-errors.js';
import type { CreateRoleInput, ListRoleQuery, UpdateRoleInput } from './role.validation.js';

export const createRole = async (data: CreateRoleInput) => {
  const existing = await prisma.role.findUnique({ where: { name: data.name } });
  if (existing) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.ROLE_ALREADY_EXISTS);
  }
  return prisma.role.create({ data });
};

/**
 * Query example: `_count` reverses the User -> Role relation to count how
 * many users currently hold each role, alongside the usual pagination.
 */
export const listRoles = async (
  query: ListRoleQuery,
): Promise<{ data: Record<string, unknown>[]; total: number }> => {
  const { page, limit, isActive } = query;

  const where: Prisma.RoleWhereInput = {};
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const [roles, total] = await Promise.all([
    prisma.role.findMany({
      where,
      orderBy: { name: 'asc' },
      ...paginationArgs(page, limit),
      include: { _count: { select: { users: true } } },
    }),
    prisma.role.count({ where }),
  ]);

  const data = roles.map(({ _count, ...role }) => ({ ...role, userCount: _count.users }));
  return { data, total };
};

/** Same reverse-relation count as `listRoles`, applied to a single role. */
export const getRoleById = async (id: string): Promise<Record<string, unknown>> => {
  const role = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!role) {
    throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.ROLE_NOT_FOUND);
  }
  const { _count, ...rest } = role;
  return { ...rest, userCount: _count.users };
};

export const updateRole = async (id: string, data: UpdateRoleInput) => {
  try {
    return await prisma.role.update({ where: { id }, data });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.ROLE_NOT_FOUND);
    }
    throw err;
  }
};

export const deleteRole = async (id: string): Promise<void> => {
  const usersWithRole = await prisma.user.count({ where: { roleId: id } });
  if (usersWithRole > 0) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.ROLE_IN_USE);
  }

  try {
    await prisma.role.delete({ where: { id } });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.ROLE_NOT_FOUND);
    }
    throw err;
  }
};
