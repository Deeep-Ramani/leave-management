import { z } from 'zod';
import { booleanQuery, paginationQuerySchema } from '../../common/validations/common.validation.js';
import { roleNameSchema, roleSchema } from '../../common/validations/role.schema.js';

export { roleSchema };

export const createRoleSchema = {
  body: z.object({
    name: roleNameSchema,
    description: z.string().max(500).default(''),
    permissions: z.array(z.string()).default([]),
    isActive: z.boolean().default(true),
  }),
};

export const updateRoleSchema = {
  body: z.object({
    description: z.string().max(500).optional(),
    permissions: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
  }),
};

export const listRoleQuerySchema = {
  query: paginationQuerySchema.extend({
    isActive: booleanQuery.optional(),
  }),
};

export type CreateRoleInput = z.infer<typeof createRoleSchema.body>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema.body>;
export type ListRoleQuery = z.infer<typeof listRoleQuerySchema.query>;

// ─── Responses ────────────────────────────────────────────────────────────────

export const roleWithCountSchema = roleSchema
  .extend({ userCount: z.number().int() })
  .meta({ id: 'RoleWithUserCount' });
