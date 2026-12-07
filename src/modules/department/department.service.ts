import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { ServiceError } from '../../common/utils/service-error.js';
import { paginationArgs } from '../../common/utils/pagination.js';
import { decimalToNumber, isPrismaNotFoundError } from '../../common/utils/prisma-errors.js';
import type {
  CreateDepartmentInput,
  ListDepartmentQuery,
  UpdateDepartmentInput,
} from './department.validation.js';

const MANAGER_SELECT = { id: true, name: true, email: true } as const;

export const createDepartment = async (data: CreateDepartmentInput) => {
  const existing = await prisma.department.findFirst({
    where: { OR: [{ name: data.name }, { code: data.code }] },
  });
  if (existing) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.DEPARTMENT_ALREADY_EXISTS);
  }

  const { manager, metadata, ...rest } = data;
  const department = await prisma.department.create({
    data: { ...rest, managerId: manager ?? null, metadata: metadata as Prisma.InputJsonValue },
  });
  return { ...department, budget: decimalToNumber(department.budget) };
};

/**
 * Query example: joins the department's manager and folds its members down
 * to a live count via Prisma's `_count`, alongside the usual pagination.
 */
export const listDepartments = async (
  query: ListDepartmentQuery,
): Promise<{ data: Record<string, unknown>[]; total: number }> => {
  const { page, limit, isActive, search } = query;

  const where: Prisma.DepartmentWhereInput = {};
  if (isActive !== undefined) where.isActive = isActive === 'true';
  if (search) where.name = { contains: search, mode: 'insensitive' };

  const [departments, total] = await Promise.all([
    prisma.department.findMany({
      where,
      orderBy: { name: 'asc' },
      ...paginationArgs(page, limit),
      include: { manager: { select: MANAGER_SELECT }, _count: { select: { members: true } } },
    }),
    prisma.department.count({ where }),
  ]);

  const data = departments.map(({ _count, budget, ...department }) => ({
    ...department,
    budget: decimalToNumber(budget),
    memberCount: _count.members,
  }));

  return { data, total };
};

/** Plain `include` example — the simpler alternative to a `_count`/join for a single row. */
export const getDepartmentById = async (id: string) => {
  const department = await prisma.department.findUnique({
    where: { id },
    include: { manager: { select: MANAGER_SELECT } },
  });
  if (!department) {
    throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.DEPARTMENT_NOT_FOUND);
  }
  return { ...department, budget: decimalToNumber(department.budget) };
};

export const updateDepartment = async (id: string, data: UpdateDepartmentInput) => {
  const { manager, metadata, ...rest } = data;

  // Annotated explicitly: TS can't otherwise resolve the Checked/Unchecked update-input
  // union from a conditionally-spread object, even though `managerId` alone disambiguates it.
  const updateData: Prisma.DepartmentUncheckedUpdateInput = {
    ...rest,
    ...(manager !== undefined ? { managerId: manager } : {}),
    ...(metadata !== undefined ? { metadata: metadata as Prisma.InputJsonValue } : {}),
  };

  try {
    const department = await prisma.department.update({ where: { id }, data: updateData });
    return { ...department, budget: decimalToNumber(department.budget) };
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.DEPARTMENT_NOT_FOUND);
    }
    throw err;
  }
};

export const deleteDepartment = async (id: string): Promise<void> => {
  const memberCount = await prisma.user.count({ where: { departmentId: id } });
  if (memberCount > 0) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.DEPARTMENT_IN_USE);
  }

  try {
    await prisma.department.delete({ where: { id } });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.DEPARTMENT_NOT_FOUND);
    }
    throw err;
  }
};
