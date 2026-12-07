import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { messages } from '../../common/constants/messages.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import * as userService from './user.service.js';
import { buildPaginationMeta } from '../../common/utils/pagination.js';
import { sendResponse } from '../../common/utils/send-response.js';
import { ServiceError } from '../../common/utils/service-error.js';
import type { CreateUserInput, ListUserQuery, UpdateUserInput } from './user.validation.js';

export const create = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await userService.createUser(req.body as CreateUserInput);
    sendResponse.created(res, { user }, messages.USER_CREATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const list = async (req: Request, res: Response): Promise<void> => {
  try {
    const query = req.query as unknown as ListUserQuery;
    const { data, total } = await userService.listUsers(query);
    sendResponse.paginated(
      res,
      data,
      buildPaginationMeta(query.page, query.limit, total),
      messages.USERS_FETCHED,
    );
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const getById = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const user = await userService.getUserById(req.params.id);
    sendResponse.ok(res, { user }, messages.USER_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const update = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const user = await userService.updateUser(req.params.id, req.body as UpdateUserInput);
    sendResponse.ok(res, { user }, messages.USER_UPDATED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const remove = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      throw new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTHENTICATION_REQUIRED);
    }
    await userService.deleteUser(req.params.id, req.user.userId);
    sendResponse.ok(res, null, messages.USER_DELETED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};
