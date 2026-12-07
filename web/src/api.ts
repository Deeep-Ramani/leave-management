/**
 * The only file that talks to the backend. Every call:
 *  - sends the access token as `Authorization: Bearer ...`
 *  - on 401 "ACCESS_TOKEN_EXPIRED", swaps the refresh token for a new pair once and retries
 *  - unwraps the API envelope `{ success, data, meta }` or throws an ApiError
 *    carrying the server's `code`, `message` and field-level `errors`.
 */

export interface FieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors: FieldError[] = [],
  ) {
    super(message);
  }
}

const STORAGE_KEY = 'leave-session';

export interface Session {
  accessToken: string;
  refreshToken: string;
}

export const loadSession = (): Session | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
};

export const saveSession = (session: Session | null): void => {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: session lives in memory only */
  }
};

let session = loadSession();
let onSessionLost: () => void = () => undefined;

export const setSession = (next: Session | null): void => {
  session = next;
  saveSession(next);
};
export const onLogout = (fn: () => void): void => {
  onSessionLost = fn;
};

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: Record<string, unknown>;
  code?: string;
  message?: string;
  errors?: FieldError[];
}

const refresh = async (): Promise<boolean> => {
  if (!session) return false;
  const res = await fetch('/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  });
  if (!res.ok) return false;
  const body = (await res.json()) as Envelope<Session>;
  setSession({ accessToken: body.data.accessToken, refreshToken: body.data.refreshToken });
  return true;
};

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
  retried = false,
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
      ...(session && { Authorization: `Bearer ${session.accessToken}` }),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;

  if (res.status === 401 && body.code === 'ACCESS_TOKEN_EXPIRED' && !retried && (await refresh())) {
    return api<T>(path, options, true);
  }
  if (res.status === 401 && path !== '/auth/login') {
    setSession(null);
    onSessionLost();
  }
  if (!res.ok || !body.success) {
    throw new ApiError(
      res.status,
      body.code ?? 'UNKNOWN',
      body.message ?? 'Request failed',
      body.errors,
    );
  }
  return { data: body.data, meta: body.meta };
}

// ─── Types mirroring the API responses ─────────────────────────────────────────

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface UserRef {
  id: string;
  name: string;
  email: string;
}

export interface Me extends UserRef {
  departmentId: string | null;
  role: { name: string; permissions: string[] };
}

export interface LeaveType {
  id: string;
  code: string;
  name: string;
  deductsBalance: boolean;
  requiresApproval: boolean;
  defaultAllowance: number;
  carryOverMax: number;
}

export interface Balance {
  leaveType: { id: string; code: string; name: string; deductsBalance: boolean };
  year: number;
  allocated: number;
  carriedOver: number;
  used: number;
  pending: number;
  remaining: number;
}

export interface LeaveRequest {
  id: string;
  employee: UserRef;
  leaveType: { id: string; code: string; name: string };
  startDate: string;
  endDate: string;
  days: number;
  note: string;
  status: LeaveStatus;
  decidedBy: UserRef | null;
  decidedAt: string | null;
  decisionReason: string | null;
  createdAt: string;
}

export interface PendingApproval extends LeaveRequest {
  teamOverlaps: {
    requestId: string;
    employee: UserRef;
    leaveType: string;
    startDate: string;
    endDate: string;
    status: LeaveStatus;
  }[];
}

export interface LeaveEvent {
  id: string;
  action: string;
  fromStatus: LeaveStatus | null;
  toStatus: LeaveStatus;
  reason: string | null;
  actor: UserRef;
  createdAt: string;
}

export interface CalendarEntry {
  requestId: string;
  employee: UserRef;
  department: { id: string; name: string } | null;
  leaveType: { id: string; code: string; name: string };
  startDate: string;
  endDate: string;
  status: LeaveStatus;
}

export interface Department {
  id: string;
  name: string;
  code: string;
}

export const hasPermission = (me: Me | null, permission: string): boolean =>
  !!me && me.role.permissions.some(p => p === permission || p === `${permission.split(':')[0]}:*`);
