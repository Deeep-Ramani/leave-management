import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http-status.js';
import type { Permission } from '../constants/permissions.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import type { RoleName } from '../../generated/prisma/client.js';
import { hasAnyPermission } from '../utils/permission.util.js';
import { ServiceError } from '../utils/service-error.js';

/**
 * Coarse check on the role name. Must run after `authenticate`.
 * @example router.delete('/:id', authenticate, authorize('admin'), controller.remove)
 */
export const authorize =
  (...allowedRoles: RoleName[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTHENTICATION_REQUIRED));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.FORBIDDEN));
    }
    next();
  };

/**
 * Fine-grained check on the role's permission strings (any one of `required` is enough).
 * Takes typed PERMISSIONS constants, so a typo is a compile error.
 * @example requirePermission(PERMISSIONS.DEPARTMENTS_DELETE)
 */
export const requirePermission =
  (...required: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTHENTICATION_REQUIRED));
    }
    if (!hasAnyPermission(req.user.permissions, required)) {
      return next(new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.FORBIDDEN));
    }
    next();
  };
