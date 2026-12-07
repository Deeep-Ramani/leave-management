import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http-status.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import { sendResponse } from '../utils/send-response.js';
import { ServiceError } from '../utils/service-error.js';

/**
 * Catches errors raised outside controllers (validate/auth/rbac/upload middleware,
 * malformed JSON, unknown routes). Controllers handle their own errors with the
 * same sendResponse.error, so there is exactly one error → response mapping.
 */
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }
  sendResponse.error(res, err);
};

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(
    new ServiceError(
      HTTP_STATUS.NOT_FOUND,
      ErrorCode.ROUTE_NOT_FOUND,
      `Route ${req.method} ${req.originalUrl} not found`,
    ),
  );
};
