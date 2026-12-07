import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { authenticate } from '../../common/middlewares/auth.middleware.js';
import { requirePermission } from '../../common/middlewares/rbac.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import {
  bearerAuth,
  errorResponse,
  jsonBody,
  paginatedResponse,
  registry,
  successResponse,
} from '../../common/utils/openapi.js';
import { uuidParamSchema } from '../../common/validations/common.validation.js';
import * as leaveController from './leave.controller.js';
import {
  balancesQuerySchema,
  calendarEntrySchema,
  calendarQuerySchema,
  createLeaveTypeSchema,
  leaveBalanceSchema,
  leaveEventSchema,
  leaveRequestSchema,
  leaveTypeSchema,
  listMyRequestsQuerySchema,
  openYearSchema,
  pendingApprovalSchema,
  pendingApprovalsQuerySchema,
  rejectLeaveRequestSchema,
  submitLeaveRequestSchema,
} from './leave.validation.js';

/*
 * Mounted at /api/v1/leave. Every route needs a valid access token
 * (no anonymous access anywhere). Middleware order, as in the rest of the app:
 * authenticate → requirePermission → validate → controller.
 */

const router = Router();
const tags = ['Leave'];
const base = '/api/v1/leave';
const requestData = z.object({ request: leaveRequestSchema });
const idParams = { params: uuidParamSchema };

router.use(authenticate);

// ─── Leave types ───────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: `${base}/types`,
  tags,
  summary: 'Active leave types and their rules (balance, approval, allowance, carry-over)',
  security: bearerAuth,
  responses: {
    200: successResponse('Leave types', z.object({ leaveTypes: z.array(leaveTypeSchema) })),
    401: errorResponse('Not authenticated'),
  },
});
router.get('/types', leaveController.listTypes);

registry.registerPath({
  method: 'post',
  path: `${base}/types`,
  tags,
  summary: 'Create a leave type (HR/Admin). A new rule is new data, not new code.',
  security: bearerAuth,
  request: { body: jsonBody(createLeaveTypeSchema.body) },
  responses: {
    201: successResponse('Leave type created', z.object({ leaveType: leaveTypeSchema })),
    400: errorResponse('Validation error'),
    403: errorResponse('Missing leave-types:write'),
    409: errorResponse('Code already used'),
  },
});
router.post(
  '/types',
  requirePermission(PERMISSIONS.LEAVE_TYPES_WRITE),
  validate(createLeaveTypeSchema),
  leaveController.createType,
);

// ─── Balances ──────────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: `${base}/balances`,
  tags,
  summary: 'My balances for a year (default: this year), with pending days',
  security: bearerAuth,
  request: { query: balancesQuerySchema.query },
  responses: {
    200: successResponse(
      'Balances',
      z.object({ year: z.number().int(), balances: z.array(leaveBalanceSchema) }),
    ),
  },
});
router.get('/balances', validate(balancesQuerySchema), leaveController.myBalances);

registry.registerPath({
  method: 'post',
  path: `${base}/years`,
  tags,
  summary: 'Open a leave year for everyone: allowance + capped carry-over (HR/Admin, idempotent)',
  security: bearerAuth,
  request: { body: jsonBody(openYearSchema.body) },
  responses: {
    201: successResponse(
      'Year opened',
      z.object({ year: z.number().int(), created: z.number().int(), skipped: z.number().int() }),
    ),
    403: errorResponse('Missing leave-balances:write'),
  },
});
router.post(
  '/years',
  requirePermission(PERMISSIONS.LEAVE_BALANCES_WRITE),
  validate(openYearSchema),
  leaveController.openYear,
);

// ─── My requests ───────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'post',
  path: `${base}/requests`,
  tags,
  summary: 'Submit a leave request (types without approval are approved at once)',
  security: bearerAuth,
  request: { body: jsonBody(submitLeaveRequestSchema.body) },
  responses: {
    201: successResponse('Request submitted', requestData),
    400: errorResponse('Invalid dates, no working days, spans two years, or no approver'),
    404: errorResponse('Leave type not found'),
    409: errorResponse('Overlaps your own request, or not enough balance'),
  },
});
router.post('/requests', validate(submitLeaveRequestSchema), leaveController.submit);

registry.registerPath({
  method: 'get',
  path: `${base}/requests`,
  tags,
  summary: 'My leave requests (paginated, filter by status/year)',
  security: bearerAuth,
  request: { query: listMyRequestsQuerySchema.query },
  responses: { 200: paginatedResponse('My requests', leaveRequestSchema) },
});
router.get('/requests', validate(listMyRequestsQuerySchema), leaveController.listMine);

registry.registerPath({
  method: 'post',
  path: `${base}/requests/{id}/cancel`,
  tags,
  summary: 'Cancel my pending or approved (not yet started) request; gives the balance back',
  security: bearerAuth,
  request: idParams,
  responses: {
    200: successResponse('Cancelled', requestData),
    404: errorResponse('Not your request'),
    409: errorResponse('Already decided/cancelled, or the leave has started'),
  },
});
router.post('/requests/:id/cancel', validate(idParams), leaveController.cancel);

registry.registerPath({
  method: 'get',
  path: `${base}/requests/{id}/history`,
  tags,
  summary: 'Audit trail of a request: who did what, when, and why',
  security: bearerAuth,
  request: idParams,
  responses: {
    200: successResponse('History', z.object({ events: z.array(leaveEventSchema) })),
    404: errorResponse('Not found or not visible to you'),
  },
});
router.get('/requests/:id/history', validate(idParams), leaveController.history);

// ─── Approvals (manager) ───────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: `${base}/approvals`,
  tags,
  summary: 'Pending requests from my direct reports, each with team overlaps',
  security: bearerAuth,
  request: { query: pendingApprovalsQuerySchema.query },
  responses: {
    200: paginatedResponse('Approval queue', pendingApprovalSchema),
    403: errorResponse('Missing leave:approve'),
  },
});
router.get(
  '/approvals',
  requirePermission(PERMISSIONS.LEAVE_APPROVE),
  validate(pendingApprovalsQuerySchema),
  leaveController.pending,
);

registry.registerPath({
  method: 'post',
  path: `${base}/approvals/{id}/approve`,
  tags,
  summary: 'Approve a pending request of a direct report (race-safe)',
  security: bearerAuth,
  request: idParams,
  responses: {
    200: successResponse('Approved', requestData),
    403: errorResponse('Missing leave:approve, or your own request'),
    404: errorResponse('Not a request from your direct reports'),
    409: errorResponse('Already decided, or not enough balance'),
  },
});
router.post(
  '/approvals/:id/approve',
  requirePermission(PERMISSIONS.LEAVE_APPROVE),
  validate(idParams),
  leaveController.approve,
);

registry.registerPath({
  method: 'post',
  path: `${base}/approvals/{id}/reject`,
  tags,
  summary: 'Reject a pending request of a direct report (reason required)',
  security: bearerAuth,
  request: { params: uuidParamSchema, body: jsonBody(rejectLeaveRequestSchema.body) },
  responses: {
    200: successResponse('Rejected', requestData),
    400: errorResponse('Reason missing'),
    404: errorResponse('Not a request from your direct reports'),
    409: errorResponse('Already decided'),
  },
});
router.post(
  '/approvals/:id/reject',
  requirePermission(PERMISSIONS.LEAVE_APPROVE),
  validate(rejectLeaveRequestSchema),
  leaveController.reject,
);

// ─── Team calendar ─────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: `${base}/calendar`,
  tags,
  summary: 'Who is off in a month: my department by default; another or all needs calendar:all',
  security: bearerAuth,
  request: { query: calendarQuerySchema.query },
  responses: {
    200: paginatedResponse('Calendar entries', calendarEntrySchema),
    400: errorResponse('Bad month'),
    403: errorResponse('Another department without calendar:all'),
  },
});
router.get('/calendar', validate(calendarQuerySchema), leaveController.calendar);

export default router;
