/**
 * Stable, machine-readable identifier returned in every error response
 * alongside the human-readable `message` (`{ success: false, code, message }`).
 * Clients should switch on `code` — `message` is for humans/logs and can be
 * reworded or translated without being a breaking change.
 *
 * Uses the const-object + derived-union-type pattern (matches ROLE_NAMES-style
 * unions elsewhere in this codebase) rather than a native TS `enum` — plain
 * objects tree-shake cleanly and don't need special-casing under
 * `isolatedModules` the way `const enum` does.
 */
export const ErrorCode = {
  // Generic / system — assigned in utils/resolve-error.ts for errors that
  // aren't a hand-thrown ServiceError (Zod, Prisma, Multer, JWT, unknown).
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_ID: 'INVALID_ID',
  RECORD_NOT_FOUND: 'RECORD_NOT_FOUND',
  DUPLICATE_KEY: 'DUPLICATE_KEY',
  INVALID_REFERENCE: 'INVALID_REFERENCE',
  INVALID_TOKEN: 'INVALID_TOKEN',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  MALFORMED_JSON: 'MALFORMED_JSON',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',

  // Auth / sessions
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCESS_TOKEN_EXPIRED: 'ACCESS_TOKEN_EXPIRED',
  INVALID_ACCESS_TOKEN: 'INVALID_ACCESS_TOKEN',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  REFRESH_TOKEN_REUSED: 'REFRESH_TOKEN_REUSED',
  INVALID_TOKEN_TYPE: 'INVALID_TOKEN_TYPE',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  ACCOUNT_DEACTIVATED: 'ACCOUNT_DEACTIVATED',
  FORBIDDEN: 'FORBIDDEN',
  DEFAULT_ROLE_NOT_CONFIGURED: 'DEFAULT_ROLE_NOT_CONFIGURED',

  // Users
  USER_ALREADY_EXISTS: 'USER_ALREADY_EXISTS',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  CANNOT_DELETE_SELF: 'CANNOT_DELETE_SELF',

  // Roles
  ROLE_ALREADY_EXISTS: 'ROLE_ALREADY_EXISTS',
  ROLE_NOT_FOUND: 'ROLE_NOT_FOUND',
  ROLE_IN_USE: 'ROLE_IN_USE',

  // Departments
  DEPARTMENT_ALREADY_EXISTS: 'DEPARTMENT_ALREADY_EXISTS',
  DEPARTMENT_NOT_FOUND: 'DEPARTMENT_NOT_FOUND',
  DEPARTMENT_IN_USE: 'DEPARTMENT_IN_USE',

  // Files
  FILE_REQUIRED: 'FILE_REQUIRED',
  FILES_REQUIRED: 'FILES_REQUIRED',
  UNSUPPORTED_FILE_TYPE: 'UNSUPPORTED_FILE_TYPE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  TOO_MANY_FILES: 'TOO_MANY_FILES',
  UNEXPECTED_FILE_FIELD: 'UNEXPECTED_FILE_FIELD',
  FILE_UPLOAD_ERROR: 'FILE_UPLOAD_ERROR',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',

  // Background jobs
  JOB_NOT_FOUND: 'JOB_NOT_FOUND',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
