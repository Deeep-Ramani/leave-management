import type { Request, Response } from 'express';
import { messages } from '../../common/constants/messages.js';
import { buildPaginationMeta } from '../../common/utils/pagination.js';
import { sendResponse } from '../../common/utils/send-response.js';
import * as leaveService from './leave.service.js';
import type {
  CalendarQuery,
  CreateLeaveTypeInput,
  ListMyRequestsQuery,
  SubmitLeaveRequestInput,
} from './leave.validation.js';

/*
 * Same template as every controller: read validated input → call ONE service
 * function → sendResponse. No rules and no Prisma here.
 * `req.user!` is safe: every leave route runs after `authenticate`.
 */

const actorOf = (req: Request): leaveService.Actor => ({
  userId: req.user!.userId,
  permissions: req.user!.permissions,
});

// Leave types
export const listTypes = async (_req: Request, res: Response): Promise<void> => {
  try {
    sendResponse.ok(
      res,
      { leaveTypes: await leaveService.listLeaveTypes() },
      messages.LEAVE_TYPES_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const createType = async (req: Request, res: Response): Promise<void> => {
  try {
    const leaveType = await leaveService.createLeaveType(req.body as CreateLeaveTypeInput);
    sendResponse.created(res, { leaveType }, messages.LEAVE_TYPE_CREATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

// Balances
export const myBalances = async (req: Request, res: Response): Promise<void> => {
  try {
    const year = (req.query as { year?: number }).year ?? new Date().getUTCFullYear();
    const balances = await leaveService.getBalances(req.user!.userId, year);
    sendResponse.ok(res, { year, balances }, messages.LEAVE_BALANCES_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const openYear = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await leaveService.openYear((req.body as { year: number }).year);
    sendResponse.created(res, result, messages.LEAVE_YEAR_OPENED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

// Requests (employee)
export const submit = async (req: Request, res: Response): Promise<void> => {
  try {
    const request = await leaveService.submitRequest(
      req.user!.userId,
      req.body as SubmitLeaveRequestInput,
    );
    sendResponse.created(res, { request }, messages.LEAVE_REQUEST_SUBMITTED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const listMine = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as ListMyRequestsQuery;
    const { data, total } = await leaveService.listMyRequests(req.user!.userId, query);
    sendResponse.paginated(
      res,
      data,
      buildPaginationMeta(query.page, query.limit, total),
      messages.LEAVE_REQUESTS_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const cancel = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const request = await leaveService.cancelRequest(req.user!.userId, req.params.id);
    sendResponse.ok(res, { request }, messages.LEAVE_REQUEST_CANCELLED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const history = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const events = await leaveService.getHistory(actorOf(req), req.params.id);
    sendResponse.ok(res, { events }, messages.LEAVE_HISTORY_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

// Approvals (manager)
export const pending = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as { page: number; limit: number };
    const { data, total } = await leaveService.listPendingApprovals(req.user!.userId, query);
    sendResponse.paginated(
      res,
      data,
      buildPaginationMeta(query.page, query.limit, total),
      messages.LEAVE_REQUESTS_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const approve = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const request = await leaveService.approveRequest(req.user!.userId, req.params.id);
    sendResponse.ok(res, { request }, messages.LEAVE_REQUEST_APPROVED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const reject = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const { reason } = req.body as { reason: string };
    const request = await leaveService.rejectRequest(req.user!.userId, req.params.id, reason);
    sendResponse.ok(res, { request }, messages.LEAVE_REQUEST_REJECTED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

// Calendar
export const calendar = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as CalendarQuery;
    const { data, total } = await leaveService.getCalendar(actorOf(req), query);
    sendResponse.paginated(
      res,
      data,
      { ...buildPaginationMeta(query.page, query.limit, total), month: query.month },
      messages.CALENDAR_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};
