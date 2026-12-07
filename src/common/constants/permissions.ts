/**
 * Every permission string the app knows about. Routes use `PERMISSIONS.X`
 * (never a raw string), so a typo is a compile error instead of a silent lockout.
 * `resource:*` grants every action on that resource (see utils/permission.util.ts).
 */
export const PERMISSIONS = {
  USERS_ALL: 'users:*',
  USERS_READ: 'users:read',
  USERS_WRITE: 'users:write',
  USERS_DELETE: 'users:delete',

  ROLES_ALL: 'roles:*',
  ROLES_WRITE: 'roles:write',
  ROLES_DELETE: 'roles:delete',

  DEPARTMENTS_ALL: 'departments:*',
  DEPARTMENTS_READ: 'departments:read',
  DEPARTMENTS_WRITE: 'departments:write',
  DEPARTMENTS_DELETE: 'departments:delete',

  /** Decide (approve/reject) leave for direct reports. Admin deliberately does not have it. */
  LEAVE_APPROVE: 'leave:approve',
  LEAVE_TYPES_WRITE: 'leave-types:write',
  /** Open a new leave year (seed balances + carry-over). */
  LEAVE_BALANCES_WRITE: 'leave-balances:write',
  /** See the calendar of any department, or the whole company. */
  CALENDAR_ALL: 'calendar:all',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
