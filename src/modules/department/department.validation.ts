import { z } from 'zod';
import {
  booleanQuery,
  jsonObject,
  paginationQuerySchema,
  timestamps,
  userRefSchema,
  uuid,
} from '../../common/validations/common.validation.js';

export const createDepartmentSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(120),
    code: z.string().trim().min(2).max(10),
    description: z.string().max(1000).default(''),
    budget: z.number().nonnegative().default(0),
    manager: uuid.optional().meta({ description: 'Manager (User) id' }),
    isActive: z.boolean().default(true),
    metadata: jsonObject.default({}),
  }),
};

export const updateDepartmentSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    code: z.string().trim().min(2).max(10).optional(),
    description: z.string().max(1000).optional(),
    budget: z.number().nonnegative().optional(),
    manager: uuid.nullable().optional().meta({ description: 'Manager (User) id, null to unset' }),
    isActive: z.boolean().optional(),
    metadata: jsonObject.optional(),
  }),
};

export const listDepartmentQuerySchema = {
  query: paginationQuerySchema.extend({
    isActive: booleanQuery.optional(),
    search: z.string().max(120).optional().meta({ description: 'Case-insensitive match on name' }),
  }),
};

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema.body>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema.body>;
export type ListDepartmentQuery = z.infer<typeof listDepartmentQuerySchema.query>;

// ─── Responses ────────────────────────────────────────────────────────────────

const departmentBase = {
  id: uuid,
  name: z.string(),
  code: z.string().meta({ example: 'ENG' }),
  description: z.string(),
  budget: z.number(),
  managerId: uuid.nullable(),
  isActive: z.boolean(),
  metadata: jsonObject,
  ...timestamps,
};

export const departmentSchema = z
  .object({ ...departmentBase, manager: userRefSchema.nullable().optional() })
  .meta({ id: 'Department' });

export const departmentListItemSchema = z
  .object({ ...departmentBase, manager: userRefSchema.nullable(), memberCount: z.number().int() })
  .meta({ id: 'DepartmentListItem' });
