import { z } from 'zod';
import {
  booleanQuery,
  emailSchema,
  jsonObject,
  paginationQuerySchema,
  passwordSchema,
  uuid,
} from '../../common/validations/common.validation.js';
import { userSchema } from '../../common/validations/user.schema.js';

export const createUserSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(120),
    email: emailSchema,
    password: passwordSchema,
    role: uuid.meta({ description: 'Role id' }),
    department: uuid.nullable().optional().meta({ description: 'Department id' }),
    phone: z.string().max(20).nullable().optional(),
    dateOfBirth: z.coerce.date().nullable().optional(),
    isActive: z.boolean().default(true),
    metadata: jsonObject.default({}),
  }),
};

/** Admin-facing profile update — deliberately excludes email/password (owned by the auth flows). */
export const updateUserSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    role: uuid.optional(),
    department: uuid.nullable().optional(),
    phone: z.string().max(20).nullable().optional(),
    dateOfBirth: z.coerce.date().nullable().optional(),
    isActive: z.boolean().optional(),
    metadata: jsonObject.optional(),
  }),
};

export const listUserQuerySchema = {
  query: paginationQuerySchema.extend({
    role: uuid.optional(),
    department: uuid.optional(),
    isActive: booleanQuery.optional(),
    search: z.string().max(120).optional(),
  }),
};

export type CreateUserInput = z.infer<typeof createUserSchema.body>;
export type UpdateUserInput = z.infer<typeof updateUserSchema.body>;
export type ListUserQuery = z.infer<typeof listUserQuerySchema.query>;

// ─── Responses ────────────────────────────────────────────────────────────────

export { userSchema };
