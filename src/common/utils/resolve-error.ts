import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { HTTP_STATUS } from '../constants/http-status.js';
import { messageFor } from '../constants/messages.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import { Prisma } from '../../generated/prisma/client.js';
import { ServiceError } from './service-error.js';

export interface ResolvedError {
  statusCode: number;
  code: ErrorCode;
  message: string;
  errors?: unknown;
}

const resolved = (statusCode: number, code: ErrorCode, errors?: unknown): ResolvedError => ({
  statusCode,
  code,
  message: messageFor(code),
  ...(errors !== undefined && { errors }),
});

const PRISMA_ERRORS: Record<string, [number, ErrorCode]> = {
  P2025: [HTTP_STATUS.NOT_FOUND, ErrorCode.RECORD_NOT_FOUND],
  P2002: [HTTP_STATUS.CONFLICT, ErrorCode.DUPLICATE_KEY],
  P2003: [HTTP_STATUS.BAD_REQUEST, ErrorCode.INVALID_REFERENCE],
  P2023: [HTTP_STATUS.BAD_REQUEST, ErrorCode.INVALID_ID],
};

const MULTER_ERRORS: Record<string, ErrorCode> = {
  LIMIT_FILE_SIZE: ErrorCode.FILE_TOO_LARGE,
  LIMIT_FILE_COUNT: ErrorCode.TOO_MANY_FILES,
  LIMIT_UNEXPECTED_FILE: ErrorCode.UNEXPECTED_FILE_FIELD,
};

/**
 * THE single mapping from "anything that was thrown" to an HTTP error.
 * Used by sendResponse.error (and therefore by every controller and the error middleware).
 * Anything not recognized here is a bug → 500.
 */
export const resolveError = (err: unknown): ResolvedError => {
  if (err instanceof ServiceError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      ...(err.details !== undefined && { errors: err.details }),
    };
  }

  if (err instanceof ZodError) {
    const errors = err.issues.map(issue => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
    }));
    return resolved(HTTP_STATUS.BAD_REQUEST, ErrorCode.VALIDATION_ERROR, errors);
  }

  // Defense-in-depth: services pre-check existence/uniqueness themselves, so these
  // mostly guard against a race between the check and the write.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapping = PRISMA_ERRORS[err.code];
    if (mapping) return resolved(...mapping);
  }

  if (err instanceof MulterError) {
    return resolved(
      HTTP_STATUS.BAD_REQUEST,
      MULTER_ERRORS[err.code] ?? ErrorCode.FILE_UPLOAD_ERROR,
    );
  }

  if (
    err instanceof Error &&
    ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name)
  ) {
    return resolved(HTTP_STATUS.UNAUTHORIZED, ErrorCode.INVALID_TOKEN);
  }

  // Thrown by express.json() before any route runs.
  if (typeof err === 'object' && err !== null && 'type' in err) {
    if (err.type === 'entity.parse.failed') {
      return resolved(HTTP_STATUS.BAD_REQUEST, ErrorCode.MALFORMED_JSON);
    }
    if (err.type === 'entity.too.large') {
      return resolved(HTTP_STATUS.PAYLOAD_TOO_LARGE, ErrorCode.PAYLOAD_TOO_LARGE);
    }
  }

  return resolved(HTTP_STATUS.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_SERVER_ERROR);
};
