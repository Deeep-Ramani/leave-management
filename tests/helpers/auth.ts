import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import type { RoleName } from '../../src/generated/prisma/client.js';
import { hashPassword } from '../../src/common/utils/password.js';

let counter = 0;

/**
 * Creates a user with a specific role directly (bypassing self-service
 * /auth/register, which always assigns "employee") and logs them in.
 * Requires roles to already be seeded — tests/setup.ts does this once per file.
 */
export const loginAs = async (
  roleName: RoleName,
  overrides: Partial<{ name: string; email: string; password: string }> = {},
): Promise<{ token: string; userId: string }> => {
  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) {
    throw new Error(`Role "${roleName}" is not seeded — check tests/setup.ts`);
  }

  counter += 1;
  const password = overrides.password ?? 'Passw0rd!';
  const email = overrides.email ?? `${roleName}-${counter}@example.com`;
  const hashedPassword = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      name: overrides.name ?? `${roleName} user ${counter}`,
      email,
      password: hashedPassword,
      roleId: role.id,
    },
  });

  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return { token: res.body.data.accessToken as string, userId: user.id };
};
