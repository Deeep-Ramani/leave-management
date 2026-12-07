import { z } from 'zod';
import { dateTime, jsonObject, timestamps, uuid } from './common.validation.js';
import { roleSchema } from './role.schema.js';

// Shared response schema: referenced by the auth module, so it lives here rather than in user.validation.ts.
/** Never contains password/tokenVersion — services select fields explicitly. */
export const userSchema = z
  .object({
    id: uuid,
    name: z.string(),
    email: z.email(),
    phone: z.string().nullable(),
    dateOfBirth: dateTime.nullable(),
    isActive: z.boolean(),
    metadata: jsonObject,
    role: roleSchema,
    department: z.object({ id: uuid, name: z.string(), code: z.string() }).loose().nullable(),
    departmentId: uuid.nullable().optional(),
    ...timestamps,
  })
  .meta({ id: 'User' });
