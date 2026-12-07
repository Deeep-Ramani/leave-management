import { messageFor } from '../constants/messages.js';
import type { HttpStatus } from '../constants/http-status.js';
import type { ErrorCode } from '../enums/error-code.enum.js';

/**
 * The error services throw for any expected failure (not found, conflict, forbidden, ...).
 * The message comes from constants/messages.ts by default — pass one only for dynamic text.
 *
 * @example throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.DEPARTMENT_NOT_FOUND);
 */
export class ServiceError extends Error {
  readonly statusCode: HttpStatus;
  readonly code: ErrorCode;
  /** Optional field-level details, returned to the client as `errors`. */
  readonly details?: unknown;

  constructor(statusCode: HttpStatus, code: ErrorCode, message?: string, details?: unknown) {
    super(message ?? messageFor(code));
    this.name = 'ServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
