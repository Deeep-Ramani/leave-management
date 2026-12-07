import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { ServiceError } from '../../common/utils/service-error.js';
import { hashPassword } from '../../common/utils/password.js';
import { paginationArgs } from '../../common/utils/pagination.js';
import { isPrismaNotFoundError } from '../../common/utils/prisma-errors.js';
import type { CreateUserInput, ListUserQuery, UpdateUserInput } from './user.validation.js';

/** Never includes `password`/`tokenVersion` — selected explicitly instead of fetched-then-stripped. */
const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  dateOfBirth: true,
  isActive: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
  role: true,
  department: true,
} as const;

const assertReferencesExist = async (role?: string, department?: string | null): Promise<void> => {
  if (role && !(await prisma.role.findUnique({ where: { id: role } }))) {
    throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.ROLE_NOT_FOUND);
  }
  if (department && !(await prisma.department.findUnique({ where: { id: department } }))) {
    throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.DEPARTMENT_NOT_FOUND);
  }
};

export const createUser = async (data: CreateUserInput) => {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.USER_ALREADY_EXISTS);
  }
  await assertReferencesExist(data.role, data.department);

  const { role, department, password, metadata, ...rest } = data;
  const hashedPassword = await hashPassword(password);

  return prisma.user.create({
    data: {
      ...rest,
      password: hashedPassword,
      roleId: role,
      departmentId: department ?? null,
      metadata: metadata as Prisma.InputJsonValue,
    },
    select: SAFE_USER_SELECT,
  });
};

/** Query example: role + department selected in directly, password/tokenVersion never fetched at all. */
export const listUsers = async (
  query: ListUserQuery,
): Promise<{ data: Record<string, unknown>[]; total: number }> => {
  const { page, limit, role, department, isActive, search } = query;

  const where: Prisma.UserWhereInput = {};
  if (role) where.roleId = role;
  if (department) where.departmentId = department;
  if (isActive !== undefined) where.isActive = isActive === 'true';
  if (search) where.name = { contains: search, mode: 'insensitive' };

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...paginationArgs(page, limit),
      select: SAFE_USER_SELECT,
    }),
    prisma.user.count({ where }),
  ]);

  return { data, total };
};

export const getUserById = async (id: string) => {
  const user = await prisma.user.findUnique({ where: { id }, select: SAFE_USER_SELECT });
  if (!user) {
    throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.USER_NOT_FOUND);
  }
  return user;
};

export const updateUser = async (id: string, data: UpdateUserInput) => {
  await assertReferencesExist(data.role, data.department);

  const { role, department, metadata, ...rest } = data;

  // Annotated explicitly: TS can't otherwise resolve the Checked/Unchecked update-input
  // union from a conditionally-spread object, even though `roleId`/`departmentId` alone disambiguate it.
  const updateData: Prisma.UserUncheckedUpdateInput = {
    ...rest,
    ...(role !== undefined ? { roleId: role } : {}),
    ...(department !== undefined ? { departmentId: department } : {}),
    ...(metadata !== undefined ? { metadata: metadata as Prisma.InputJsonValue } : {}),
  };

  try {
    return await prisma.user.update({ where: { id }, data: updateData, select: SAFE_USER_SELECT });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.USER_NOT_FOUND);
    }
    throw err;
  }
};

export const deleteUser = async (id: string, requestingUserId: string): Promise<void> => {
  if (id === requestingUserId) {
    throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.CANNOT_DELETE_SELF);
  }

  try {
    await prisma.user.delete({ where: { id } });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.USER_NOT_FOUND);
    }
    throw err;
  }
};
