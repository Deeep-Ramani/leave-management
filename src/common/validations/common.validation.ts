import { z } from 'zod';
import { PAGINATION, PASSWORD_RULES } from '../constants/app.constants.js';

/** Building blocks reused by every validation file. */

export const uuid = z.uuid({ error: 'Invalid id' });

/** Trimmed + lowercased before validating, so "A@x.com " and "a@x.com" are the same account. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const passwordSchema = z
  .string()
  .min(PASSWORD_RULES.MIN_LENGTH)
  .max(PASSWORD_RULES.MAX_LENGTH);

export const booleanQuery = z.enum(['true', 'false']);

export const jsonObject = z.record(z.string(), z.unknown());

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION.MAX_LIMIT)
    .default(PAGINATION.DEFAULT_LIMIT),
});

export const uuidParamSchema = z.object({ id: uuid });

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

// ─── Response shapes shared by several resources (documentation only) ───────────

export const dateTime = z.iso.datetime();

export const timestamps = { createdAt: dateTime, updatedAt: dateTime };

export const userRefSchema = z
  .object({ id: uuid, name: z.string(), email: z.email() })
  .meta({ id: 'UserRef', description: 'A related user (id, name, email only)' });

export const departmentRefSchema = z
  .object({ id: uuid, name: z.string(), code: z.string() })
  .meta({ id: 'DepartmentRef', description: 'A related department (id, name, code only)' });
