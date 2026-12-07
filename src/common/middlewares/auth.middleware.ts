import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http-status.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import * as authService from '../../modules/auth/auth.service.js';
import { type AccessTokenPayload, verifyAccessToken } from '../utils/jwt.js';
import { setRequestUserId } from '../utils/request-context.js';
import { ServiceError } from '../utils/service-error.js';

/** Requires a valid `Authorization: Bearer <access token>` and sets `req.user`. */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    return next(new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTHENTICATION_REQUIRED));
  }

  let payload: AccessTokenPayload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    const code =
      err instanceof Error && err.name === 'TokenExpiredError'
        ? ErrorCode.ACCESS_TOKEN_EXPIRED
        : ErrorCode.INVALID_ACCESS_TOKEN;
    return next(new ServiceError(HTTP_STATUS.UNAUTHORIZED, code));
  }

  if (payload.type !== 'access') {
    return next(new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.INVALID_TOKEN_TYPE));
  }

  // Re-checked against the DB on every request, so a revoked session (logout-all,
  // single-device login, deactivation, role change) takes effect immediately.
  try {
    const user = await authService.getSessionUser(payload);
    req.user = {
      userId: user.id,
      email: user.email,
      role: user.role.name,
      permissions: user.role.permissions,
    };
    setRequestUserId(user.id);
    next();
  } catch (err) {
    next(err);
  }
};
