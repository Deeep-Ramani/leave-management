import { stat } from 'node:fs/promises';
import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../common/constants/http-status.js';
import { messages } from '../../common/constants/messages.js';
import { ErrorCode } from '../../common/enums/error-code.enum.js';
import { storageService } from './storage/index.js';
import { LocalStorageService } from './storage/local-storage.service.js';
import { sendResponse } from '../../common/utils/send-response.js';
import { ServiceError } from '../../common/utils/service-error.js';

const toMetadata = async (file: Express.Multer.File) => {
  const result = await storageService.upload({
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
  });
  return {
    key: result.key,
    url: result.url,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  };
};

export const uploadFile = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.FILE_REQUIRED);
    }
    const file = await toMetadata(req.file);
    sendResponse.created(res, { file }, messages.FILE_UPLOADED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

export const uploadFiles = async (req: Request, res: Response): Promise<void> => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      throw new ServiceError(HTTP_STATUS.BAD_REQUEST, ErrorCode.FILES_REQUIRED);
    }
    const uploaded = await Promise.all(files.map(toMetadata));
    sendResponse.created(res, { files: uploaded }, messages.FILES_UPLOADED);
  } catch (error) {
    sendResponse.error(res, error);
  }
};

/** Local driver only: streams a stored file to an authenticated caller. */
export const downloadFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const key = [req.params.key].flat().join('/');
    if (!(storageService instanceof LocalStorageService)) {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.FILE_NOT_FOUND);
    }

    let filePath: string;
    try {
      filePath = storageService.resolvePath(key);
      if (!(await stat(filePath)).isFile()) throw new Error('not a file');
    } catch {
      throw new ServiceError(HTTP_STATUS.NOT_FOUND, ErrorCode.FILE_NOT_FOUND);
    }

    res.sendFile(filePath, { dotfiles: 'deny' }, error => {
      if (error && !res.headersSent) sendResponse.error(res, error);
    });
  } catch (error) {
    sendResponse.error(res, error);
  }
};
