import type { Request, Response } from 'express';
import { messages } from '../../common/constants/messages.js';
import * as roleService from './role.service.js';
import { buildPaginationMeta } from '../../common/utils/pagination.js';
import { sendResponse } from '../../common/utils/send-response.js';
import type { CreateRoleInput, ListRoleQuery, UpdateRoleInput } from './role.validation.js';

export const create = async (req: Request, res: Response): Promise<void> => {
  try {
    const role = await roleService.createRole(req.body as CreateRoleInput);
    sendResponse.created(res, { role }, messages.ROLE_CREATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const list = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as ListRoleQuery;
    const { data, total } = await roleService.listRoles(query);
    sendResponse.paginated(
      res,
      data,
      buildPaginationMeta(query.page, query.limit, total),
      messages.ROLES_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const getById = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const role = await roleService.getRoleById(req.params.id);
    sendResponse.ok(res, { role }, messages.ROLE_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const update = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const role = await roleService.updateRole(req.params.id, req.body as UpdateRoleInput);
    sendResponse.ok(res, { role }, messages.ROLE_UPDATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const remove = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    await roleService.deleteRole(req.params.id);
    sendResponse.ok(res, null, messages.ROLE_DELETED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};
