import { z } from 'zod';
import { LeaveEventAction, LeaveStatus } from '../../generated/prisma/client.js';
import {
  dateTime,
  paginationQuerySchema,
  userRefSchema,
  uuid,
} from '../../common/validations/common.validation.js';

/**
 * Every leave endpoint validates its input here, before any business logic runs.
 * A bad request (impossible date, end before start, unknown field type, missing id)
 * gets a 400 with field-level `errors` that a form can show next to each input.
 */

/** A real calendar date in YYYY-MM-DD form ("2026-02-30" is rejected). */
export const isoDate = z.iso.date({ error: 'Use a real date in YYYY-MM-DD format' });

const leaveStatusSchema = z.enum(LeaveStatus);

const MAX_REQUEST_DAYS = 60;

export const submitLeaveRequestSchema = {
  body: z
    .object({
      leaveTypeId: uuid,
      startDate: isoDate,
      endDate: isoDate,
      note: z.string().trim().max(500).default(''),
    })
    .strict()
    .refine(b => b.endDate >= b.startDate, {
      path: ['endDate'],
      error: 'End date must be on or after the start date',
    })
    .refine(
      b => (Date.parse(b.endDate) - Date.parse(b.startDate)) / 86_400_000 < MAX_REQUEST_DAYS,
      { path: ['endDate'], error: `A single request can cover at most ${MAX_REQUEST_DAYS} days` },
    ),
};

export const rejectLeaveRequestSchema = {
  params: z.object({ id: uuid }),
  body: z
    .object({
      reason: z
        .string({ error: 'A reason is required when rejecting' })
        .trim()
        .min(3, 'A reason is required when rejecting (at least 3 characters)')
        .max(500),
    })
    .strict(),
};

export const listMyRequestsQuerySchema = {
  query: paginationQuerySchema.extend({
    status: leaveStatusSchema.optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  }),
};

export const pendingApprovalsQuerySchema = { query: paginationQuerySchema };

export const balancesQuerySchema = {
  query: z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }),
};

export const openYearSchema = {
  body: z.object({ year: z.number().int().min(2000).max(2100) }).strict(),
};

export const createLeaveTypeSchema = {
  body: z
    .object({
      code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z][A-Z0-9_]{1,31}$/, 'Use 2-32 letters, digits or _ (e.g. PARENTAL)'),
      name: z.string().trim().min(2).max(80),
      deductsBalance: z.boolean().default(true),
      requiresApproval: z.boolean().default(true),
      defaultAllowance: z.number().int().min(0).max(365).default(0),
      carryOverMax: z.number().int().min(0).max(365).default(0),
    })
    .strict(),
};

export const calendarQuerySchema = {
  query: paginationQuerySchema.extend({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM, e.g. 2026-12'),
    /** Omit for your own department. Another department, or `all`, needs the calendar:all permission. */
    departmentId: z.union([uuid, z.literal('all')]).optional(),
  }),
};

export type SubmitLeaveRequestInput = z.infer<typeof submitLeaveRequestSchema.body>;
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema.body>;
export type ListMyRequestsQuery = z.infer<typeof listMyRequestsQuerySchema.query>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema.query>;

// ─── Responses (documentation only) ────────────────────────────────────────────

const leaveTypeRef = z.object({ id: uuid, code: z.string(), name: z.string() });

export const leaveTypeSchema = z
  .object({
    id: uuid,
    code: z.string(),
    name: z.string(),
    deductsBalance: z.boolean(),
    requiresApproval: z.boolean(),
    defaultAllowance: z.number().int(),
    carryOverMax: z.number().int(),
    isActive: z.boolean(),
  })
  .meta({ id: 'LeaveType' });

export const leaveRequestSchema = z
  .object({
    id: uuid,
    employee: userRefSchema,
    leaveType: leaveTypeRef,
    startDate: isoDate,
    endDate: isoDate,
    days: z.number().int(),
    note: z.string(),
    status: leaveStatusSchema,
    decidedBy: userRefSchema.nullable(),
    decidedAt: dateTime.nullable(),
    decisionReason: z.string().nullable(),
    createdAt: dateTime,
  })
  .meta({ id: 'LeaveRequest' });

export const overlapSchema = z.object({
  requestId: uuid,
  employee: userRefSchema,
  leaveType: z.string(),
  startDate: isoDate,
  endDate: isoDate,
  status: leaveStatusSchema,
});

export const pendingApprovalSchema = leaveRequestSchema
  .extend({ teamOverlaps: z.array(overlapSchema) })
  .meta({ id: 'PendingApproval' });

export const leaveBalanceSchema = z
  .object({
    leaveType: leaveTypeRef.extend({ deductsBalance: z.boolean() }),
    year: z.number().int(),
    allocated: z.number().int(),
    carriedOver: z.number().int(),
    used: z.number().int(),
    pending: z.number().int(),
    remaining: z.number().int(),
  })
  .meta({ id: 'LeaveBalance' });

export const leaveEventSchema = z
  .object({
    id: uuid,
    action: z.enum(LeaveEventAction),
    fromStatus: leaveStatusSchema.nullable(),
    toStatus: leaveStatusSchema,
    reason: z.string().nullable(),
    actor: userRefSchema,
    createdAt: dateTime,
  })
  .meta({ id: 'LeaveEvent' });

export const calendarEntrySchema = z
  .object({
    requestId: uuid,
    employee: userRefSchema,
    department: z.object({ id: uuid, name: z.string() }).nullable(),
    leaveType: leaveTypeRef,
    startDate: isoDate,
    endDate: isoDate,
    status: leaveStatusSchema,
  })
  .meta({ id: 'CalendarEntry' });
