import { z } from 'zod';
import { RoleName } from '../../generated/prisma/client.js';
import { timestamps, uuid } from './common.validation.js';

// Shared response schema: referenced by the user/auth modules, so it lives here rather than in role.validation.ts.
export const roleNameSchema = z.enum(RoleName);

export const roleSchema = z
  .object({
    id: uuid,
    name: roleNameSchema,
    description: z.string(),
    permissions: z.array(z.string()).meta({ example: ['departments:write'] }),
    isActive: z.boolean(),
    ...timestamps,
  })
  .meta({ id: 'Role' });
