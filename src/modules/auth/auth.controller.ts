import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { messages } from '../../common/constants/messages.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import * as authService from './auth.service.js';
import { sendResponse } from '../../common/utils/send-response.js';
import { ServiceError } from '../../common/utils/service-error.js';
import type { LoginInput, RefreshTokenInput, RegisterInput } from './auth.validation.js';

/** `req.user` is always set behind `authenticate`; this keeps TypeScript (and us) honest. */
const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new ServiceError(HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTHENTICATION_REQUIRED);
  }
  return req.user.userId;
};

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { user, tokens } = await authService.register(req.body as RegisterInput);
    sendResponse.created(res, { user, ...tokens }, messages.REGISTERED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { user, tokens } = await authService.login(req.body as LoginInput);
    sendResponse.ok(res, { user, ...tokens }, messages.LOGGED_IN);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const refreshToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refreshToken: token } = req.body as RefreshTokenInput;
    const tokens = await authService.refresh(token);
    sendResponse.ok(res, tokens, messages.TOKEN_REFRESHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const logout = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refreshToken: token } = req.body as RefreshTokenInput;
    await authService.logout(token);
    sendResponse.ok(res, null, messages.LOGGED_OUT);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const logoutAll = async (req: Request, res: Response): Promise<void> => {
  try {
    await authService.logoutAll(requireUserId(req));
    sendResponse.ok(res, null, messages.LOGGED_OUT_ALL);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const me = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await authService.getCurrentUser(requireUserId(req));
    sendResponse.ok(res, { user }, messages.CURRENT_USER_FETCHED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};
