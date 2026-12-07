import type { Response } from 'express';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { HTTP_STATUS } from '../constants/http-status.js';
import { messageFor, messages } from '../constants/messages.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import { reportError } from './error-reporter.js';
import type { PaginationMeta } from './pagination.js';
import { getRequestContext } from './request-context.js';
import { resolveError } from './resolve-error.js';

interface ResponseFields {
  statusCode: number;
  message: string;
  data?: unknown;
  meta?: Record<string, unknown>;
  code?: ErrorCode;
  errors?: unknown;
}

/**
 * ─── THE response envelope ───────────────────────────────────────────────────
 * Every JSON response in the app is built here — success, error, 404, 429, health.
 * To change the API's response shape, change this one function.
 *
 *   success: { success: true,  statusCode, message, data, meta? }
 *   failure: { success: false, statusCode, code, message, errors?, data?, requestId? }
 */
const send = (res: Response, fields: ResponseFields): void => {
  const { statusCode, message, data, meta, code, errors } = fields;

  if (statusCode < 400) {
    res.status(statusCode).json({
      success: true,
      statusCode,
      message,
      data: data ?? null,
      ...(meta && { meta }),
    });
    return;
  }

  // The requestId lets support find the full error in the logs; only needed for 5xx.
  const requestId = statusCode >= 500 ? getRequestContext()?.requestId : undefined;
  res.status(statusCode).json({
    success: false,
    statusCode,
    code,
    message,
    ...(errors !== undefined && { errors }),
    ...(data !== undefined && { data }),
    ...(requestId && { requestId }),
  });
};

export const sendResponse = {
  ok(res: Response, data: unknown, message: string = messages.SUCCESS): void {
    send(res, { statusCode: HTTP_STATUS.OK, message, data });
  },

  created(res: Response, data: unknown, message: string = messages.SUCCESS): void {
    send(res, { statusCode: HTTP_STATUS.CREATED, message, data });
  },

  /** 202 — the work was queued (e.g. a background job) and will finish later. */
  accepted(res: Response, data: unknown, message: string = messages.SUCCESS): void {
    send(res, { statusCode: HTTP_STATUS.ACCEPTED, message, data });
  },

  paginated(
    res: Response,
    data: unknown[],
    meta: PaginationMeta & Record<string, unknown>,
    message: string = messages.SUCCESS,
  ): void {
    send(res, { statusCode: HTTP_STATUS.OK, message, data, meta });
  },

  /**
   * Turns anything thrown (ServiceError, Zod, Prisma, ...) into the right error response.
   * Used in every controller's `catch` and by the error middleware.
   *
   * This is the ONLY place server errors are logged and reported to Sentry —
   * 4xx are expected client mistakes and are never sent to Sentry.
   */
  error(res: Response, error: unknown): void {
    const resolved = resolveError(error);
    const isServerError = resolved.statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR;

    if (isServerError) {
      logger.error('Unhandled error', {
        err: error,
        method: res.req.method,
        url: res.req.originalUrl,
      });
      reportError(error);
    } else {
      logger.debug('Request rejected', { code: resolved.code, statusCode: resolved.statusCode });
    }

    // Outside production, show the real message of unexpected errors to speed up debugging.
    const message =
      resolved.code === ErrorCode.INTERNAL_SERVER_ERROR &&
      env.NODE_ENV !== 'production' &&
      error instanceof Error
        ? error.message
        : resolved.message;

    send(res, { ...resolved, message });
  },

  /**
   * An error response that is not an exception — e.g. 429 from the rate limiter or
   * 503 from the health check. Not logged or reported.
   */
  fail(res: Response, statusCode: number, code: ErrorCode, data?: unknown): void {
    send(res, { statusCode, code, message: messageFor(code), data });
  },
};
