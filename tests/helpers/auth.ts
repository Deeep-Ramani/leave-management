import { signAccessToken } from '../../src/common/utils/jwt.js';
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

let sharedHash: string | undefined;

/**
 * Like `loginAs`, but signs the access token directly with the app's own
 * `signAccessToken` instead of calling POST /auth/login. The request still goes
 * through the real `authenticate` middleware (signature, token version, active
 * flag, role permissions). Used by suites that need many users per test, so they
 * don't trip the login rate limiter (10/window), which stays untouched.
 */
export const tokenFor = async (
  roleName: RoleName,
  overrides: Partial<{ name: string; email: string }> = {},
): Promise<{ token: string; userId: string }> => {
  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) {
    throw new Error(`Role "${roleName}" is not seeded — check tests/setup.ts`);
  }
  counter += 1;
  sharedHash ??= await hashPassword('Passw0rd!');
  const user = await prisma.user.create({
    data: {
      name: overrides.name ?? `${roleName} user ${counter}`,
      email: overrides.email ?? `${roleName}-${counter}@example.com`,
      password: sharedHash,
      roleId: role.id,
    },
  });
  const token = signAccessToken({ sub: user.id, email: user.email, tv: user.tokenVersion });
  return { token, userId: user.id };
};
