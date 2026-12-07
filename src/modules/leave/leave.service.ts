import type { Prisma } from '../../generated/prisma/client.js';
import { LeaveEventAction, LeaveStatus } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { ServiceError } from '../../common/utils/service-error.js';
import { paginationArgs } from '../../common/utils/pagination.js';
import { hasAnyPermission } from '../../common/utils/permission.util.js';
import { countWorkingDays, monthRange, toIsoDate, toUtcDate } from './leave-days.js';
import type {
  CalendarQuery,
  CreateLeaveTypeInput,
  ListMyRequestsQuery,
  SubmitLeaveRequestInput,
} from './leave.validation.js';

/** Who is calling, as set by the `authenticate` middleware. */
export interface Actor {
  userId: string;
  permissions: string[];
}

const USER_REF = { id: true, name: true, email: true } as const;
const TYPE_REF = { id: true, code: true, name: true } as const;

/** Statuses that "hold" dates: they block overlaps and show on the calendar. */
const ACTIVE_STATUSES: LeaveStatus[] = [LeaveStatus.pending, LeaveStatus.approved];

const REQUEST_INCLUDE = {
  employee: { select: USER_REF },
  leaveType: { select: TYPE_REF },
  decidedBy: { select: USER_REF },
} satisfies Prisma.LeaveRequestInclude;

type RequestRow = Prisma.LeaveRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

/** DB row → API shape: plain YYYY-MM-DD dates, nothing internal. */
const toRequestDto = (r: RequestRow) => ({
  id: r.id,
  employee: r.employee,
  leaveType: r.leaveType,
  startDate: toIsoDate(r.startDate),
  endDate: toIsoDate(r.endDate),
  days: r.days,
  note: r.note,
  status: r.status,
  decidedBy: r.decidedBy,
  decidedAt: r.decidedAt,
  decisionReason: r.decisionReason,
  createdAt: r.createdAt,
});

const notFound = (code: ErrorCode = ErrorCode.LEAVE_REQUEST_NOT_FOUND) =>
  new ServiceError(HTTP_STATUS.NOT_FOUND, code);

// ─── Leave types (rules live in data, not in code) ─────────────────────────────

export const listLeaveTypes = () =>
  prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });

export const createLeaveType = async (data: CreateLeaveTypeInput) => {
  const existing = await prisma.leaveType.findUnique({ where: { code: data.code } });
  if (existing) throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_TYPE_ALREADY_EXISTS);
  return prisma.leaveType.create({ data });
};

// ─── Balances ──────────────────────────────────────────────────────────────────

/**
 * The employee's balances for a year. `used` is the stored running total
 * (moved only by approve and cancel); `pending` is what open requests would take;
 * `remaining = allocated + carriedOver - used`.
 */
export const getBalances = async (employeeId: string, year: number) => {
  const [balances, pending] = await Promise.all([
    prisma.leaveBalance.findMany({
      where: { employeeId, year },
      include: { leaveType: { select: { ...TYPE_REF, deductsBalance: true } } },
      orderBy: { leaveType: { code: 'asc' } },
    }),
    prisma.leaveRequest.groupBy({
      by: ['leaveTypeId'],
      where: {
        employeeId,
        status: LeaveStatus.pending,
        startDate: { gte: toUtcDate(`${year}-01-01`), lte: toUtcDate(`${year}-12-31`) },
      },
      _sum: { days: true },
    }),
  ]);
  const pendingByType = new Map(pending.map(p => [p.leaveTypeId, p._sum.days ?? 0]));

  return balances.map(b => ({
    leaveType: b.leaveType,
    year: b.year,
    allocated: b.allocated,
    carriedOver: b.carriedOver,
    used: b.used,
    pending: pendingByType.get(b.leaveTypeId) ?? 0,
    remaining: b.allocated + b.carriedOver - b.used,
  }));
};

/**
 * Opens a leave year for every active employee: one balance row per
 * balance-tracked leave type, allocated = the type's default allowance,
 * carriedOver = min(last year's remaining, the type's carry-over cap).
 * Safe to run twice: existing rows are skipped, never overwritten.
 */
export const openYear = async (year: number) => {
  const [users, types, previous] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true }, select: { id: true } }),
    prisma.leaveType.findMany({ where: { isActive: true, deductsBalance: true } }),
    prisma.leaveBalance.findMany({ where: { year: year - 1 } }),
  ]);
  const lastYear = new Map(
    previous.map(b => [`${b.employeeId}:${b.leaveTypeId}`, b.allocated + b.carriedOver - b.used]),
  );

  const rows = users.flatMap(u =>
    types.map(t => ({
      employeeId: u.id,
      leaveTypeId: t.id,
      year,
      allocated: t.defaultAllowance,
      carriedOver: Math.min(Math.max(lastYear.get(`${u.id}:${t.id}`) ?? 0, 0), t.carryOverMax),
    })),
  );
  const { count } = await prisma.leaveBalance.createMany({ data: rows, skipDuplicates: true });
  return { year, created: count, skipped: rows.length - count };
};

// ─── Submit ────────────────────────────────────────────────────────────────────

/**
 * Employee submits a request. Order of checks:
 *  1. type exists and is active               → 404
 *  2. dates inside one calendar year          → 400
 *  3. at least one working day                → 400 (weekends + public holidays excluded)
 *  4. no overlap with own pending/approved     → 409
 *  5. if the type needs approval, a manager   → 400
 *  6. if the type uses a balance: remaining minus what is already pending covers it → 409
 * A type with requiresApproval=false (e.g. SICK) is approved immediately in the same
 * transaction, using the same guarded balance update as a manager approval.
 */
export const submitRequest = async (employeeId: string, input: SubmitLeaveRequestInput) => {
  const leaveType = await prisma.leaveType.findFirst({
    where: { id: input.leaveTypeId, isActive: true },
  });
  if (!leaveType) throw notFound(ErrorCode.LEAVE_TYPE_NOT_FOUND);

  const start = toUtcDate(input.startDate);
  const end = toUtcDate(input.endDate);
  const year = start.getUTCFullYear();
  if (end.getUTCFullYear() !== year) {
    throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.LEAVE_SPANS_YEARS);
  }

  const holidays = await prisma.publicHoliday.findMany({
    where: { date: { gte: start, lte: end } },
    select: { date: true },
  });
  const days = countWorkingDays(
    start,
    end,
    holidays.map(h => toIsoDate(h.date)),
  );
  if (days === 0) throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.NO_WORKING_DAYS);

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: { in: ACTIVE_STATUSES },
      startDate: { lte: end },
      endDate: { gte: start },
    },
    select: { id: true },
  });
  if (overlap) throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_OVERLAPS_EXISTING);

  if (leaveType.requiresApproval) {
    const me = await prisma.user.findUnique({
      where: { id: employeeId },
      select: { managerId: true },
    });
    if (!me?.managerId) throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.NO_APPROVER);
  }

  if (leaveType.deductsBalance) {
    const [balance] = await getBalances(employeeId, year).then(all =>
      all.filter(b => b.leaveType.id === leaveType.id),
    );
    if (!balance)
      throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.LEAVE_BALANCE_NOT_FOUND);
    // Soft check: stops an employee queueing more than they have. The hard,
    // race-proof guarantee is the guarded UPDATE in approve (see applyApproval).
    if (balance.remaining - balance.pending < days) {
      throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.INSUFFICIENT_LEAVE_BALANCE);
    }
  }

  const created = await prisma.$transaction(async tx => {
    const request = await tx.leaveRequest.create({
      data: {
        employeeId,
        leaveTypeId: leaveType.id,
        startDate: start,
        endDate: end,
        days,
        note: input.note,
      },
    });
    await tx.leaveRequestEvent.create({
      data: {
        requestId: request.id,
        actorId: employeeId,
        action: LeaveEventAction.submitted,
        toStatus: LeaveStatus.pending,
      },
    });
    if (!leaveType.requiresApproval) {
      await applyApproval(tx, request.id, employeeId, LeaveEventAction.auto_approved);
    }
    return request;
  });

  return getRequestById(created.id);
};

const getRequestById = async (id: string) => {
  const row = await prisma.leaveRequest.findUniqueOrThrow({
    where: { id },
    include: REQUEST_INCLUDE,
  });
  return toRequestDto(row);
};

// ─── Approve / reject: the concurrency-critical part ───────────────────────────

/**
 * Moves one request pending → approved and charges the balance, inside the
 * caller's transaction. Two conditional UPDATEs do all the work:
 *
 *   A) UPDATE leave_requests SET status='approved' WHERE id=$1 AND status='pending'
 *   B) UPDATE leave_balances SET used = used + days
 *        WHERE (employee, type, year) AND allocated + carried_over - used >= days
 *
 * Why this is safe when two managers (or two tabs) click Approve at once:
 *  - Postgres locks the row an UPDATE touches until the transaction ends.
 *  - The second transaction waits on that lock, then re-checks its WHERE
 *    against the committed row (READ COMMITTED). For A the status is no longer
 *    'pending', so 0 rows change → we answer 409. For B the remaining balance
 *    has dropped, so if it no longer covers the days → 0 rows → 409, and the
 *    whole transaction (including A) rolls back.
 *  - No read-then-write in application code, so nothing to race. The CHECK
 *    constraint `used <= allocated + carried_over` is a last line of defence.
 */
const applyApproval = async (
  tx: Prisma.TransactionClient,
  requestId: string,
  actorId: string,
  action: LeaveEventAction,
) => {
  const moved = await tx.leaveRequest.updateMany({
    where: { id: requestId, status: LeaveStatus.pending },
    data: { status: LeaveStatus.approved, decidedById: actorId, decidedAt: new Date() },
  });
  if (moved.count === 0) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_REQUEST_NOT_PENDING);
  }

  const request = await tx.leaveRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { leaveType: true },
  });

  if (request.leaveType.deductsBalance) {
    const year = request.startDate.getUTCFullYear();
    const charged = await tx.$executeRaw`
      UPDATE leave_balances
         SET used = used + ${request.days}, updated_at = now()
       WHERE employee_id = ${request.employeeId}::uuid
         AND leave_type_id = ${request.leaveTypeId}::uuid
         AND year = ${year}
         AND allocated + carried_over - used >= ${request.days}`;
    if (charged === 0) {
      throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.INSUFFICIENT_LEAVE_BALANCE);
    }
  }

  await tx.leaveRequestEvent.create({
    data: {
      requestId,
      actorId,
      action,
      fromStatus: LeaveStatus.pending,
      toStatus: LeaveStatus.approved,
    },
  });
};

/**
 * A manager may only see or decide requests from their direct reports.
 * Anything else answers 404, not 403, so the API never confirms that a
 * request id exists outside your team.
 */
const findReportRequest = async (managerId: string, id: string) => {
  const request = await prisma.leaveRequest.findFirst({
    where: { id, employee: { managerId } },
    select: { id: true, employeeId: true },
  });
  if (!request) throw notFound();
  if (request.employeeId === managerId) {
    throw new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.SELF_APPROVAL_FORBIDDEN);
  }
  return request;
};

export const approveRequest = async (managerId: string, id: string) => {
  await findReportRequest(managerId, id);
  await prisma.$transaction(tx => applyApproval(tx, id, managerId, LeaveEventAction.approved));
  return getRequestById(id);
};

export const rejectRequest = async (managerId: string, id: string, reason: string) => {
  await findReportRequest(managerId, id);
  await prisma.$transaction(async tx => {
    const moved = await tx.leaveRequest.updateMany({
      where: { id, status: LeaveStatus.pending },
      data: {
        status: LeaveStatus.rejected,
        decidedById: managerId,
        decidedAt: new Date(),
        decisionReason: reason,
      },
    });
    if (moved.count === 0) {
      throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_REQUEST_NOT_PENDING);
    }
    await tx.leaveRequestEvent.create({
      data: {
        requestId: id,
        actorId: managerId,
        action: LeaveEventAction.rejected,
        fromStatus: LeaveStatus.pending,
        toStatus: LeaveStatus.rejected,
        reason,
      },
    });
  });
  return getRequestById(id);
};

// ─── Cancel (the only way to "edit" an approved request) ───────────────────────

/**
 * The employee cancels their own pending or approved request. Approved rows are
 * locked by a DB trigger against date/day/type changes, so changing approved
 * leave means: cancel (balance is given back here) and submit a new request.
 * Leave that has already started cannot be cancelled.
 */
export const cancelRequest = async (employeeId: string, id: string) => {
  const request = await prisma.leaveRequest.findFirst({
    where: { id, employeeId },
    include: { leaveType: true },
  });
  if (!request) throw notFound();

  if (!ACTIVE_STATUSES.includes(request.status)) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_REQUEST_NOT_PENDING);
  }
  if (
    request.status === LeaveStatus.approved &&
    request.startDate <= toUtcDate(toIsoDate(new Date()))
  ) {
    throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_ALREADY_STARTED);
  }

  await prisma.$transaction(async tx => {
    // Guarded on the status we just read: if a manager decided it in between, 0 rows → 409.
    const moved = await tx.leaveRequest.updateMany({
      where: { id, status: request.status },
      data: { status: LeaveStatus.cancelled },
    });
    if (moved.count === 0) {
      throw new ServiceError(HTTP_STATUS.CONFLICT, ErrorCode.LEAVE_REQUEST_NOT_PENDING);
    }
    if (request.status === LeaveStatus.approved && request.leaveType.deductsBalance) {
      await tx.$executeRaw`
        UPDATE leave_balances
           SET used = used - ${request.days}, updated_at = now()
         WHERE employee_id = ${employeeId}::uuid
           AND leave_type_id = ${request.leaveTypeId}::uuid
           AND year = ${request.startDate.getUTCFullYear()}`;
    }
    await tx.leaveRequestEvent.create({
      data: {
        requestId: id,
        actorId: employeeId,
        action: LeaveEventAction.cancelled,
        fromStatus: request.status,
        toStatus: LeaveStatus.cancelled,
      },
    });
  });
  return getRequestById(id);
};

// ─── Lists ─────────────────────────────────────────────────────────────────────

export const listMyRequests = async (employeeId: string, query: ListMyRequestsQuery) => {
  const where: Prisma.LeaveRequestWhereInput = {
    employeeId,
    ...(query.status && { status: query.status }),
    ...(query.year && {
      startDate: { gte: toUtcDate(`${query.year}-01-01`), lte: toUtcDate(`${query.year}-12-31`) },
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: { startDate: 'desc' },
      ...paginationArgs(query.page, query.limit),
    }),
    prisma.leaveRequest.count({ where }),
  ]);
  return { data: rows.map(toRequestDto), total };
};

/**
 * The manager's queue: pending requests from direct reports only, oldest first.
 * Each item carries `teamOverlaps`: other people in the same department who are
 * off (pending or approved) on any of the same days. That is one indexed DB query
 * per item on the page (page size is capped), never "load everything and filter".
 */
export const listPendingApprovals = async (
  managerId: string,
  query: { page: number; limit: number },
) => {
  const where: Prisma.LeaveRequestWhereInput = {
    status: LeaveStatus.pending,
    employee: { managerId },
  };
  const [rows, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: { ...REQUEST_INCLUDE, employee: { select: { ...USER_REF, departmentId: true } } },
      orderBy: { createdAt: 'asc' },
      ...paginationArgs(query.page, query.limit),
    }),
    prisma.leaveRequest.count({ where }),
  ]);

  const data = await Promise.all(
    rows.map(async r => {
      const overlaps = r.employee.departmentId
        ? await prisma.leaveRequest.findMany({
            where: {
              id: { not: r.id },
              employeeId: { not: r.employeeId },
              status: { in: ACTIVE_STATUSES },
              startDate: { lte: r.endDate },
              endDate: { gte: r.startDate },
              employee: { departmentId: r.employee.departmentId },
            },
            include: { employee: { select: USER_REF }, leaveType: { select: { code: true } } },
            orderBy: { startDate: 'asc' },
            take: 20,
          })
        : [];
      const { departmentId: _dept, ...employee } = r.employee;
      return {
        ...toRequestDto({ ...r, employee }),
        teamOverlaps: overlaps.map(o => ({
          requestId: o.id,
          employee: o.employee,
          leaveType: o.leaveType.code,
          startDate: toIsoDate(o.startDate),
          endDate: toIsoDate(o.endDate),
          status: o.status,
        })),
      };
    }),
  );
  return { data, total };
};

// ─── Audit trail ───────────────────────────────────────────────────────────────

/** Visible to the employee, their manager, or anyone with calendar:all (HR/Admin). */
export const getHistory = async (actor: Actor, id: string) => {
  const canSeeAll = hasAnyPermission(actor.permissions, [PERMISSIONS.CALENDAR_ALL]);
  const request = await prisma.leaveRequest.findFirst({
    where: {
      id,
      ...(!canSeeAll && {
        OR: [{ employeeId: actor.userId }, { employee: { managerId: actor.userId } }],
      }),
    },
    select: { id: true },
  });
  if (!request) throw notFound();

  const events = await prisma.leaveRequestEvent.findMany({
    where: { requestId: id },
    include: { actor: { select: USER_REF } },
    orderBy: { createdAt: 'asc' },
  });
  return events.map(e => ({
    id: e.id,
    action: e.action,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    reason: e.reason,
    actor: e.actor,
    createdAt: e.createdAt,
  }));
};

// ─── Team calendar ─────────────────────────────────────────────────────────────

/**
 * Everyone off in a month, for one department (default: your own) or the whole
 * company (`departmentId=all`, needs calendar:all). The month, department and
 * status filters all run in SQL, on the (status, start_date, end_date) index,
 * and the result is paginated, so it holds up at thousands of employees.
 */
export const getCalendar = async (actor: Actor, query: CalendarQuery) => {
  const canSeeAll = hasAnyPermission(actor.permissions, [PERMISSIONS.CALENDAR_ALL]);
  const me = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { departmentId: true },
  });

  const requested = query.departmentId ?? me?.departmentId ?? null;
  if (!requested) return { data: [], total: 0 };
  if (!canSeeAll && requested !== me?.departmentId) {
    throw new ServiceError(HTTP_STATUS.FORBIDDEN, ErrorCode.FORBIDDEN);
  }

  const { from, to } = monthRange(query.month);
  const where: Prisma.LeaveRequestWhereInput = {
    status: { in: ACTIVE_STATUSES },
    startDate: { lte: to },
    endDate: { gte: from },
    ...(requested !== 'all' && { employee: { departmentId: requested } }),
  };

  const [rows, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: {
        employee: { select: { ...USER_REF, department: { select: { id: true, name: true } } } },
        leaveType: { select: TYPE_REF },
      },
      orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
      ...paginationArgs(query.page, query.limit),
    }),
    prisma.leaveRequest.count({ where }),
  ]);

  return {
    data: rows.map(r => {
      const { department, ...employee } = r.employee;
      return {
        requestId: r.id,
        employee,
        department,
        leaveType: r.leaveType,
        startDate: toIsoDate(r.startDate),
        endDate: toIsoDate(r.endDate),
        status: r.status,
      };
    }),
    total,
  };
};
