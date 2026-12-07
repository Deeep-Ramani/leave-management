import { describe, it, mock, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { ServiceError } from '../../src/common/utils/service-error.js';

/*
 * Unit test: the database, password hashing and JWT signing are mocked, so this
 * checks only auth.service's own rules (rotation, reuse detection, single-device).
 */

const envMock = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'error',
  LOG_TO_FILE: false,
  LOG_DIR: 'logs',
  SINGLE_DEVICE_LOGIN: false,
  REFRESH_TOKEN_TTL_DAYS: 7,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test swaps in its own fake
type AnyFn = (...args: any[]) => any;
const fn = () => mock.fn<AnyFn>();

const prismaMock = {
  user: { findUnique: fn(), create: fn(), update: fn() },
  role: { findUnique: fn() },
  refreshToken: {
    create: fn(),
    findUnique: fn(),
    update: fn(),
    updateMany: fn(),
    deleteMany: fn(),
  },
  // Interactive transactions get the same mock as `tx`; array transactions just run.
  $transaction: mock.fn(async (arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: unknown) => unknown)(prismaMock)
      : Promise.all(arg as unknown[]),
  ),
};

const passwordMock = {
  hashPassword: mock.fn(async () => 'hashed-password'),
  verifyPassword: mock.fn(async () => true),
  verifyAgainstDummyHash: mock.fn(async () => false),
};

const jwtMock = {
  signAccessToken: mock.fn(() => 'access-token'),
  generateRefreshToken: mock.fn(() => 'refresh-token'),
  hashRefreshToken: mock.fn((token: string) => `hash(${token})`),
};

mock.module('../../src/config/database.js', { namedExports: { prisma: prismaMock } });
mock.module('../../src/config/env.js', { namedExports: { env: envMock } });
mock.module('../../src/common/utils/password.js', { namedExports: passwordMock });
mock.module('../../src/common/utils/jwt.js', { namedExports: jwtMock });

let authService: typeof import('../../src/modules/auth/auth.service.js');

before(async () => {
  authService = await import('../../src/modules/auth/auth.service.js');
});

const rejectsWith = async (promise: Promise<unknown>, statusCode: number, code?: string) => {
  await assert.rejects(promise, (err: unknown) => {
    assert.strictEqual((err as ServiceError).statusCode, statusCode);
    if (code) assert.strictEqual((err as ServiceError).code, code);
    return true;
  });
};

const activeUser = {
  id: 'u1',
  email: 'e@example.com',
  password: 'hashed',
  tokenVersion: 0,
  isActive: true,
  roleId: 'role-1',
  role: { id: 'role-1', name: 'employee', permissions: [] },
};

const storedToken = (overrides: Record<string, unknown> = {}) => ({
  id: 'rt1',
  userId: 'u1',
  familyId: 'family-1',
  expiresAt: new Date(Date.now() + 60_000),
  revokedAt: null,
  user: activeUser,
  ...overrides,
});

describe('auth.service', () => {
  beforeEach(() => {
    envMock.SINGLE_DEVICE_LOGIN = false;
    prismaMock.user.findUnique = fn();
    prismaMock.user.create = fn();
    prismaMock.user.update = fn();
    prismaMock.role.findUnique = fn();
    prismaMock.refreshToken.create = mock.fn(async () => ({ id: 'rt-new' }));
    prismaMock.refreshToken.findUnique = fn();
    prismaMock.refreshToken.update = mock.fn(async () => ({}));
    prismaMock.refreshToken.updateMany = mock.fn(async () => ({ count: 1 }));
    // Functions destructured by the SUT at import time must be reconfigured in place.
    passwordMock.verifyPassword.mock.resetCalls();
    passwordMock.verifyPassword.mock.mockImplementation(async () => true);
    passwordMock.verifyAgainstDummyHash.mock.resetCalls();
  });

  describe('register', () => {
    it('throws 409 when the email is already registered', async () => {
      prismaMock.user.findUnique = mock.fn(async () => ({ id: 'existing' }));

      await rejectsWith(
        authService.register({ name: 'A', email: 'a@b.com', password: 'password123' }),
        409,
        'USER_ALREADY_EXISTS',
      );
    });

    it('throws 500 when the default "employee" role is not seeded', async () => {
      prismaMock.user.findUnique = mock.fn(async () => null);
      prismaMock.role.findUnique = mock.fn(async () => null);

      await rejectsWith(
        authService.register({ name: 'A', email: 'new@example.com', password: 'password123' }),
        500,
        'DEFAULT_ROLE_NOT_CONFIGURED',
      );
    });

    it('hashes the password, stores a hashed refresh token and returns the token pair', async () => {
      prismaMock.user.findUnique = mock.fn(async () => null);
      prismaMock.role.findUnique = mock.fn(async () => ({ id: 'role-1', name: 'employee' }));
      prismaMock.user.create = mock.fn(async () => activeUser);

      const result = await authService.register({
        name: 'New',
        email: 'e@example.com',
        password: 'password123',
      });

      const createArgs = prismaMock.user.create.mock.calls[0]?.arguments[0] as {
        data: { password: string };
      };
      assert.strictEqual(createArgs.data.password, 'hashed-password');

      const tokenArgs = prismaMock.refreshToken.create.mock.calls[0]?.arguments[0] as {
        data: { tokenHash: string; userId: string };
      };
      assert.strictEqual(tokenArgs.data.tokenHash, 'hash(refresh-token)');
      assert.strictEqual(tokenArgs.data.userId, 'u1');

      assert.deepStrictEqual(result.tokens, {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
      assert.ok(!('password' in result.user));
    });
  });

  describe('login', () => {
    it('runs a dummy hash check for unknown emails (no timing leak) and throws 401', async () => {
      prismaMock.user.findUnique = mock.fn(async () => null);

      await rejectsWith(
        authService.login({ email: 'no@one.com', password: 'x' }),
        401,
        'INVALID_CREDENTIALS',
      );
      assert.strictEqual(passwordMock.verifyAgainstDummyHash.mock.callCount(), 1);
    });

    it('throws 401 when the password does not match', async () => {
      prismaMock.user.findUnique = mock.fn(async () => activeUser);
      passwordMock.verifyPassword.mock.mockImplementation(async () => false);

      await rejectsWith(authService.login({ email: 'e', password: 'wrong' }), 401);
    });

    it('throws 403 when the account is deactivated', async () => {
      prismaMock.user.findUnique = mock.fn(async () => ({ ...activeUser, isActive: false }));

      await rejectsWith(authService.login({ email: 'e', password: 'right' }), 403);
    });

    it('issues tokens without touching other sessions when SINGLE_DEVICE_LOGIN is off', async () => {
      prismaMock.user.findUnique = mock.fn(async () => activeUser);

      const result = await authService.login({ email: 'e@example.com', password: 'right' });

      assert.strictEqual(prismaMock.user.update.mock.callCount(), 0);
      assert.strictEqual(prismaMock.refreshToken.updateMany.mock.callCount(), 0);
      assert.strictEqual(result.tokens.refreshToken, 'refresh-token');
    });

    it('revokes other sessions and bumps tokenVersion when SINGLE_DEVICE_LOGIN is on', async () => {
      envMock.SINGLE_DEVICE_LOGIN = true;
      prismaMock.user.findUnique = mock.fn(async () => activeUser);
      prismaMock.user.update = mock.fn(async () => ({ ...activeUser, tokenVersion: 1 }));

      await authService.login({ email: 'e@example.com', password: 'right' });

      const revoke = prismaMock.refreshToken.updateMany.mock.calls[0]?.arguments[0] as {
        where: unknown;
      };
      assert.deepStrictEqual(revoke.where, { userId: 'u1', revokedAt: null });
      assert.deepStrictEqual(
        (prismaMock.user.update.mock.calls[0]?.arguments[0] as { data: unknown }).data,
        { tokenVersion: { increment: 1 } },
      );
    });
  });

  describe('refresh', () => {
    it('throws 401 INVALID_REFRESH_TOKEN for an unknown token', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () => null);

      await rejectsWith(authService.refresh('nope'), 401, 'INVALID_REFRESH_TOKEN');
    });

    it('throws 401 INVALID_REFRESH_TOKEN for an expired token', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () =>
        storedToken({ expiresAt: new Date(Date.now() - 1000) }),
      );

      await rejectsWith(authService.refresh('old'), 401, 'INVALID_REFRESH_TOKEN');
    });

    it('revokes the whole family when an already-used token is presented', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () =>
        storedToken({ revokedAt: new Date() }),
      );

      await rejectsWith(authService.refresh('stolen'), 401, 'REFRESH_TOKEN_REUSED');
      const where = (
        prismaMock.refreshToken.updateMany.mock.calls[0]?.arguments[0] as {
          where: unknown;
        }
      ).where;
      assert.deepStrictEqual(where, { familyId: 'family-1', revokedAt: null });
    });

    it('throws 403 when the account is deactivated', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () =>
        storedToken({ user: { ...activeUser, isActive: false } }),
      );

      await rejectsWith(authService.refresh('token'), 403, 'ACCOUNT_DEACTIVATED');
    });

    it('rotates: revokes the old token, stores a new one in the same family, links them', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () => storedToken());

      const tokens = await authService.refresh('token');

      assert.deepStrictEqual(tokens, {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
      const created = prismaMock.refreshToken.create.mock.calls[0]?.arguments[0] as {
        data: { familyId: string };
      };
      assert.strictEqual(created.data.familyId, 'family-1');
      assert.deepStrictEqual(prismaMock.refreshToken.update.mock.calls[0]?.arguments[0], {
        where: { id: 'rt1' },
        data: { replacedById: 'rt-new' },
      });
    });

    it('treats a lost race (token revoked between read and write) as reuse', async () => {
      prismaMock.refreshToken.findUnique = mock.fn(async () => storedToken());
      prismaMock.refreshToken.updateMany = mock.fn(async () => ({ count: 0 }));

      await rejectsWith(authService.refresh('token'), 401, 'REFRESH_TOKEN_REUSED');
      assert.strictEqual(prismaMock.refreshToken.create.mock.callCount(), 0);
    });
  });

  describe('getSessionUser', () => {
    const payload = { sub: 'u1', email: 'e@example.com', tv: 0, type: 'access' as const };

    it('throws 401 when the user no longer exists', async () => {
      prismaMock.user.findUnique = mock.fn(async () => null);
      await rejectsWith(authService.getSessionUser(payload), 401, 'USER_NOT_FOUND');
    });

    it('throws 401 SESSION_EXPIRED when tokenVersion changed (logout-all / new device)', async () => {
      prismaMock.user.findUnique = mock.fn(async () => ({ ...activeUser, tokenVersion: 1 }));
      await rejectsWith(authService.getSessionUser(payload), 401, 'SESSION_EXPIRED');
    });

    it('throws 403 when the account is deactivated', async () => {
      prismaMock.user.findUnique = mock.fn(async () => ({ ...activeUser, isActive: false }));
      await rejectsWith(authService.getSessionUser(payload), 403, 'ACCOUNT_DEACTIVATED');
    });

    it('returns the user for a valid session', async () => {
      prismaMock.user.findUnique = mock.fn(async () => activeUser);
      assert.strictEqual((await authService.getSessionUser(payload)).id, 'u1');
    });
  });
});
