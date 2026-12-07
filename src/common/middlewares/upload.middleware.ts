import type { NextFunction, Request, Response } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import multer, { type FileFilterCallback } from 'multer';
import { UPLOAD } from '../constants/app.constants.js';
import { HTTP_STATUS } from '../constants/http-status.js';
import { ErrorCode } from '../enums/error-code.enum.js';
import { ServiceError } from '../utils/service-error.js';

const ALLOWED_MIME_TYPES: readonly string[] = UPLOAD.ALLOWED_MIME_TYPES;

const unsupported = (mimeType: string) =>
  new ServiceError(
    HTTP_STATUS.BAD_REQUEST,
    ErrorCode.UNSUPPORTED_FILE_TYPE,
    `Unsupported file type: ${mimeType}`,
  );

// First, cheap check on the client-declared Content-Type.
const fileFilter = (_req: Request, file: Express.Multer.File, callback: FileFilterCallback) => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    callback(unsupported(file.mimetype));
    return;
  }
  callback(null, true);
};

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: UPLOAD.MAX_FILE_SIZE_BYTES, files: UPLOAD.MAX_FILES },
});

/**
 * Second check on the real bytes ("magic numbers"): the declared Content-Type can be
 * spoofed, so a renamed .exe pretending to be image/png is rejected here.
 */
const verifyFileContent = async (req: Request, _res: Response, next: NextFunction) => {
  const files = req.file ? [req.file] : ((req.files as Express.Multer.File[] | undefined) ?? []);
  for (const file of files) {
    const detected = await fileTypeFromBuffer(file.buffer);
    if (!detected || !ALLOWED_MIME_TYPES.includes(detected.mime)) {
      return next(unsupported(detected?.mime ?? 'unknown'));
    }
  }
  next();
};

export const uploadSingle = [upload.single('file'), verifyFileContent];
export const uploadMultiple = [upload.array('files', UPLOAD.MAX_FILES), verifyFileContent];
