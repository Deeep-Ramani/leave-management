import type { Request, Response } from 'express';
import { messages } from '../../common/constants/messages.js';
import * as departmentService from './department.service.js';
import { buildPaginationMeta } from '../../common/utils/pagination.js';
import { sendResponse } from '../../common/utils/send-response.js';
import type {
  CreateDepartmentInput,
  ListDepartmentQuery,
  UpdateDepartmentInput,
} from './department.validation.js';

/*
 * Controller template (every controller in this folder looks like this):
 *   1. read already-validated input from req (validate() ran in the route)
 *   2. call ONE service function
 *   3. reply with sendResponse.*  — errors go to sendResponse.error in the catch
 * No business rules and no Prisma here; those belong in the service.
 */

export const create = async (req: Request, res: Response): Promise<void> => {
  try {
    const department = await departmentService.createDepartment(req.body as CreateDepartmentInput);
    sendResponse.created(res, { department }, messages.DEPARTMENT_CREATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const list = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as ListDepartmentQuery;
    const { data, total } = await departmentService.listDepartments(query);
    sendResponse.paginated(
      res,
      data,
      buildPaginationMeta(query.page, query.limit, total),
      messages.DEPARTMENTS_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const getById = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const department = await departmentService.getDepartmentById(req.params.id);
    sendResponse.ok(res, { department }, messages.DEPARTMENT_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const update = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const department = await departmentService.updateDepartment(
      req.params.id,
      req.body as UpdateDepartmentInput,
    );
    sendResponse.ok(res, { department }, messages.DEPARTMENT_UPDATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const remove = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    await departmentService.deleteDepartment(req.params.id);
    sendResponse.ok(res, null, messages.DEPARTMENT_DELETED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};
