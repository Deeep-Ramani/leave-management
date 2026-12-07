import { ErrorCode } from '../enums/error-code.enum.js';

/**
 * Every user-facing message in one place. Services and controllers pass a key,
 * never an English string — so wording changes (or i18n later) happen here only.
 *
 * `errorMessages` must have an entry for every ErrorCode: adding a code without
 * a message is a compile error.
 */
const errorMessages = {
  [ErrorCode.VALIDATION_ERROR]: 'Validation failed',
  [ErrorCode.INVALID_ID]: 'Invalid id',
  [ErrorCode.RECORD_NOT_FOUND]: 'The requested record no longer exists',
  [ErrorCode.DUPLICATE_KEY]: 'Duplicate value for a unique field',
  [ErrorCode.INVALID_REFERENCE]: 'Request references a record that does not exist',
  [ErrorCode.INVALID_TOKEN]: 'Invalid or expired token',
  [ErrorCode.ROUTE_NOT_FOUND]: 'Route not found',
  [ErrorCode.MALFORMED_JSON]: 'Request body is not valid JSON',
  [ErrorCode.PAYLOAD_TOO_LARGE]: 'Request body is too large',
  [ErrorCode.TOO_MANY_REQUESTS]: 'Too many requests, please try again later',
  [ErrorCode.SERVICE_UNAVAILABLE]: 'Service is temporarily unavailable',
  [ErrorCode.INTERNAL_SERVER_ERROR]: 'Something went wrong',

  [ErrorCode.AUTHENTICATION_REQUIRED]: 'Authentication required',
  [ErrorCode.INVALID_CREDENTIALS]: 'Invalid email or password',
  [ErrorCode.ACCESS_TOKEN_EXPIRED]: 'Access token expired',
  [ErrorCode.INVALID_ACCESS_TOKEN]: 'Invalid access token',
  [ErrorCode.INVALID_REFRESH_TOKEN]: 'Invalid or expired refresh token',
  [ErrorCode.REFRESH_TOKEN_REUSED]: 'Refresh token was already used — please log in again',
  [ErrorCode.INVALID_TOKEN_TYPE]: 'Invalid token type',
  [ErrorCode.SESSION_EXPIRED]: 'Session expired, please log in again',
  [ErrorCode.ACCOUNT_DEACTIVATED]: 'This account has been deactivated',
  [ErrorCode.FORBIDDEN]: 'You do not have permission to perform this action',
  [ErrorCode.DEFAULT_ROLE_NOT_CONFIGURED]: 'Default role is not configured — run "pnpm seed"',

  [ErrorCode.USER_ALREADY_EXISTS]: 'A user with this email already exists',
  [ErrorCode.USER_NOT_FOUND]: 'User not found',
  [ErrorCode.CANNOT_DELETE_SELF]: 'You cannot delete your own account',

  [ErrorCode.ROLE_ALREADY_EXISTS]: 'Role already exists',
  [ErrorCode.ROLE_NOT_FOUND]: 'Role not found',
  [ErrorCode.ROLE_IN_USE]: 'Cannot delete a role that is still assigned to users',

  [ErrorCode.DEPARTMENT_ALREADY_EXISTS]: 'A department with this name or code already exists',
  [ErrorCode.DEPARTMENT_NOT_FOUND]: 'Department not found',
  [ErrorCode.DEPARTMENT_IN_USE]: 'Cannot delete a department that still has members',

  [ErrorCode.FILE_REQUIRED]: 'No file uploaded',
  [ErrorCode.FILES_REQUIRED]: 'No files uploaded',
  [ErrorCode.UNSUPPORTED_FILE_TYPE]: 'Unsupported file type',
  [ErrorCode.FILE_TOO_LARGE]: 'File is too large',
  [ErrorCode.TOO_MANY_FILES]: 'Too many files',
  [ErrorCode.UNEXPECTED_FILE_FIELD]: 'Unexpected file field',
  [ErrorCode.FILE_UPLOAD_ERROR]: 'File upload failed',
  [ErrorCode.FILE_NOT_FOUND]: 'File not found',

  [ErrorCode.JOB_NOT_FOUND]: 'Job not found',

  [ErrorCode.LEAVE_TYPE_NOT_FOUND]: 'Leave type does not exist or is inactive',
  [ErrorCode.LEAVE_TYPE_ALREADY_EXISTS]: 'A leave type with this code already exists',
  [ErrorCode.LEAVE_REQUEST_NOT_FOUND]: 'Leave request not found',
  [ErrorCode.LEAVE_SPANS_YEARS]: 'A leave request must start and end in the same calendar year',
  [ErrorCode.NO_WORKING_DAYS]: 'The selected dates contain no working days',
  [ErrorCode.LEAVE_BALANCE_NOT_FOUND]: 'No leave balance has been opened for that year',
  [ErrorCode.INSUFFICIENT_LEAVE_BALANCE]: 'Not enough leave balance for this request',
  [ErrorCode.LEAVE_OVERLAPS_EXISTING]: 'The dates overlap a leave request you already have',
  [ErrorCode.NO_APPROVER]: 'You have no manager to approve this leave type',
  [ErrorCode.LEAVE_REQUEST_NOT_PENDING]:
    'Only pending requests can be decided; this one was already decided',
  [ErrorCode.SELF_APPROVAL_FORBIDDEN]: 'You cannot decide your own leave request',
  [ErrorCode.LEAVE_ALREADY_STARTED]: 'Leave that has already started cannot be cancelled',
} as const satisfies Record<ErrorCode, string>;

const successMessages = {
  LEAVE_REQUEST_SUBMITTED: 'Leave request submitted',
  LEAVE_REQUESTS_FETCHED: 'Leave requests fetched',
  LEAVE_REQUEST_FETCHED: 'Leave request fetched',
  LEAVE_REQUEST_APPROVED: 'Leave request approved',
  LEAVE_REQUEST_REJECTED: 'Leave request rejected',
  LEAVE_REQUEST_CANCELLED: 'Leave request cancelled',
  LEAVE_HISTORY_FETCHED: 'Leave request history fetched',
  LEAVE_BALANCES_FETCHED: 'Leave balances fetched',
  LEAVE_YEAR_OPENED: 'Leave year opened',
  LEAVE_TYPES_FETCHED: 'Leave types fetched',
  LEAVE_TYPE_CREATED: 'Leave type created',
  CALENDAR_FETCHED: 'Team calendar fetched',

  SUCCESS: 'Request completed successfully',
  HEALTHY: 'Service is healthy',

  REGISTERED: 'Registration successful',
  LOGGED_IN: 'Login successful',
  TOKEN_REFRESHED: 'Token refreshed',
  LOGGED_OUT: 'Logged out',
  LOGGED_OUT_ALL: 'Logged out from all devices',
  CURRENT_USER_FETCHED: 'Current user fetched',

  USER_CREATED: 'User created',
  USERS_FETCHED: 'Users fetched',
  USER_FETCHED: 'User fetched',
  USER_UPDATED: 'User updated',
  USER_DELETED: 'User deleted',

  ROLE_CREATED: 'Role created',
  ROLES_FETCHED: 'Roles fetched',
  ROLE_FETCHED: 'Role fetched',
  ROLE_UPDATED: 'Role updated',
  ROLE_DELETED: 'Role deleted',

  DEPARTMENT_CREATED: 'Department created',
  DEPARTMENTS_FETCHED: 'Departments fetched',
  DEPARTMENT_FETCHED: 'Department fetched',
  DEPARTMENT_UPDATED: 'Department updated',
  DEPARTMENT_DELETED: 'Department deleted',

  FILE_UPLOADED: 'File uploaded',
  FILES_UPLOADED: 'Files uploaded',
} as const;

export const messages = { ...successMessages, ...errorMessages } as const;

/** Message for an ErrorCode — used by ServiceError when no custom message is given. */
export const messageFor = (code: ErrorCode): string => errorMessages[code];
