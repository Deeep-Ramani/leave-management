import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { DEFAULT_ROLE_NAME } from '../../common/constants/app.constants.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import type { Prisma, User } from '../../generated/prisma/client.js';
import {
  type AccessTokenPayload,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from '../../common/utils/jwt.js';
import {
  hashPassword,
  verifyAgainstDummyHash,
  verifyPassword,
} from '../../common/utils/password.js';
import { toSafeUser } from '../../common/utils/sanitize-user.js';
import { ServiceError } from '../../common/utils/service-error.js';
import type { LoginInput, RegisterInput } from './auth.validation.js';

/**
 * Auth model
 * ──────────
 * - Access token: short-lived JWT (15m), sent as `Authorization: Bearer`.
 * - Refresh token: random string, stored only as a SHA-256 hash in `refresh_tokens`.
 *   Each use ROTATES it (old one revoked, new one issued). All tokens from one login
 *   share a `familyId`; presenting an already-rotated token means it was stolen,
 *   so the whole family is revoked.
 * - `tokenVersion` on the user: bumping it invalidates every access token at once
 *   (logout-all, single-device login).
 */

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

type Db = Prisma.TransactionClient | typeof prisma;

const DAY_MS = 24 * 60 * 60 * 1000;

const unauthorized = (code: ErrorCode) => new ServiceError(HTTP_STATUS.UNAUTHORIZED, code);

/** Signs an access token and stores a new refresh token in the given family. */
const issueTokens = async (
  user: Pick<User, 'id' | 'email' | 'tokenVersion'>,
  familyId: string = randomUUID(),
  db: Db = prisma,
): Promise<{ tokens: AuthTokens; refreshTokenId: string }> => {
  const refreshToken = generateRefreshToken();
  const record = await db.refreshToken.create({
    data: {
      userId: user.id,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS),
    },
  });

  return {
    tokens: {
      accessToken: signAccessToken({ sub: user.id, email: user.email, tv: user.tokenVersion }),
      refreshToken,
    },
    refreshTokenId: record.id,
  };
};

const revokeFamily = (familyId: string, db: Db = prisma) =>
  db.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

const revokeAllForUser = (userId: string, db: Db = prisma) =>
  db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

export const register = async (data: RegisterInput) => {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.USER_ALREADY_EXISTS);
  }

  const defaultRole = await prisma.role.findUnique({ where: { name: DEFAULT_ROLE_NAME } });
  if (!defaultRole) {
    // Only happens if the database was never seeded — see src/database/seeders.
    throw new ServiceError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ErrorCode.DEFAULT_ROLE_NOT_CONFIGURED,
    );
  }

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      password: await hashPassword(data.password),
      roleId: defaultRole.id,
    },
    include: { role: true },
  });

  const { tokens } = await issueTokens(user);
  return { user: toSafeUser(user), tokens };
};

export const login = async (data: LoginInput) => {
  const user = await prisma.user.findUnique({
    where: { email: data.email },
    include: { role: true },
  });

  // Same work whether or not the email exists, so timing doesn't reveal registered emails.
  const passwordMatches = user
    ? await verifyPassword(user.password, data.password)
    : await verifyAgainstDummyHash(data.password);

  if (!user || !passwordMatches) {
    throw unauthorized(ErrorCode.INVALID_CREDENTIALS);
  }
  if (!user.isActive) {
    throw new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.ACCOUNT_DEACTIVATED);
  }

  // Cheap per-user cleanup, so expired tokens never pile up even if the scheduler is not running
  // (the nightly maintenance job additionally purges users who never log in again).
  await prisma.refreshToken.deleteMany({
    where: { userId: user.id, expiresAt: { lt: new Date() } },
  });

  if (!env.SINGLE_DEVICE_LOGIN) {
    const { tokens } = await issueTokens(user);
    return { user: toSafeUser(user), tokens };
  }

  // Single-device mode: sign out every other device, then start a fresh session.
  return prisma.$transaction(async tx => {
    await revokeAllForUser(user.id, tx);
    const rotatedUser = await tx.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
      include: { role: true },
    });
    const { tokens } = await issueTokens(rotatedUser, undefined, tx);
    return { user: toSafeUser(rotatedUser), tokens };
  });
};

export const refresh = async (refreshToken: string): Promise<AuthTokens> => {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    include: { user: true },
  });

  if (!record || record.expiresAt <= new Date()) {
    throw unauthorized(ErrorCode.INVALID_REFRESH_TOKEN);
  }

  if (record.revokedAt) {
    // A rotated (already used) token came back — assume it was stolen.
    await revokeFamily(record.familyId);
    logger.warn('Refresh token reuse detected — token family revoked', {
      userId: record.userId,
      familyId: record.familyId,
    });
    throw unauthorized(ErrorCode.REFRESH_TOKEN_REUSED);
  }

  if (!record.user.isActive) {
    throw new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.ACCOUNT_DEACTIVATED);
  }

  return prisma.$transaction(async tx => {
    // Conditional update = only one of two concurrent refreshes with the same token wins.
    const { count } = await tx.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      throw unauthorized(ErrorCode.REFRESH_TOKEN_REUSED);
    }

    const { tokens, refreshTokenId } = await issueTokens(record.user, record.familyId, tx);
    await tx.refreshToken.update({
      where: { id: record.id },
      data: { replacedById: refreshTokenId },
    });
    return tokens;
  });
};

/** Ends the session the refresh token belongs to. Succeeds silently for unknown tokens. */
export const logout = async (refreshToken: string): Promise<void> => {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
  });
  if (record) {
    await revokeFamily(record.familyId);
  }
};

/** Ends every session of the user, including still-valid access tokens. */
export const logoutAll = async (userId: string): Promise<void> => {
  await prisma.$transaction([
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } }),
  ]);
};

export const getCurrentUser = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true, department: true },
  });
  if (!user) {
    throw unauthorized(ErrorCode.USER_NOT_FOUND);
  }
  return toSafeUser(user);
};

/**
 * Used by auth.middleware on every authenticated request: the token signature alone
 * isn't enough — the user must still exist, be active, and the session not revoked.
 */
export const getSessionUser = async (payload: AccessTokenPayload) => {
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { role: true },
  });
  if (!user) {
    throw unauthorized(ErrorCode.USER_NOT_FOUND);
  }
  if (user.tokenVersion !== payload.tv) {
    throw unauthorized(ErrorCode.SESSION_EXPIRED);
  }
  if (!user.isActive) {
    throw new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.ACCOUNT_DEACTIVATED);
  }
  return user;
};

/** Deletes expired refresh tokens — run daily by the background worker (jobs/schedules.ts). */
export const purgeExpiredRefreshTokens = async (): Promise<number> => {
  const { count } = await prisma.refreshToken.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return count;
};
