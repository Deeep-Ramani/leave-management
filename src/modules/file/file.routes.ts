import { Router } from 'express';
import { z } from 'zod';
import { UPLOAD } from '../../common/constants/app.constants.js';
import * as fileController from './file.controller.js';
import { env } from '../../config/env.js';
import { authenticate } from '../../common/middlewares/auth.middleware.js';
import { uploadMultiple, uploadSingle } from '../../common/middlewares/upload.middleware.js';
import {
  bearerAuth,
  errorResponse,
  registry,
  successResponse,
} from '../../common/utils/openapi.js';

const router = Router();
const tags = ['Files'];

const uploadedFileSchema = z
  .object({
    key: z.string(),
    url: z.url().meta({
      description: 'Download URL (may expire or require auth depending on the storage driver)',
    }),
    originalName: z.string(),
    mimeType: z.string(),
    size: z.number().int(),
  })
  .meta({ id: 'UploadedFile' });

const multipart = (schema: z.ZodType) => ({
  required: true,
  content: { 'multipart/form-data': { schema } },
});

const allowedTypes = `Allowed: ${UPLOAD.ALLOWED_MIME_TYPES.join(', ')}; max ${String(UPLOAD.MAX_FILE_SIZE_BYTES / 1024 / 1024)}MB each`;

registry.registerPath({
  method: 'post',
  path: '/api/v1/files',
  tags,
  summary: 'Upload a single file',
  description: allowedTypes,
  security: bearerAuth,
  request: {
    body: multipart(z.object({ file: z.string().meta({ format: 'binary' }) })),
  },
  responses: {
    201: successResponse('File uploaded', z.object({ file: uploadedFileSchema })),
    400: errorResponse('Missing, too large or unsupported file'),
  },
});
router.post('/', authenticate, uploadSingle, fileController.uploadFile);

registry.registerPath({
  method: 'post',
  path: '/api/v1/files/multiple',
  tags,
  summary: `Upload multiple files (up to ${String(UPLOAD.MAX_FILES)})`,
  description: allowedTypes,
  security: bearerAuth,
  request: {
    body: multipart(z.object({ files: z.array(z.string().meta({ format: 'binary' })) })),
  },
  responses: {
    201: successResponse('Files uploaded', z.object({ files: z.array(uploadedFileSchema) })),
    400: errorResponse('Missing, too large or unsupported files'),
  },
});
router.post('/multiple', authenticate, uploadMultiple, fileController.uploadFiles);

// Only the local driver serves files itself; other drivers return their own URLs.
if (env.STORAGE_DRIVER === 'local') {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/files/content/{key}',
    tags,
    summary: 'Download a stored file (local storage driver only)',
    description:
      'The key is the `key` returned by the upload endpoints, e.g. `uploads/<uuid>-photo.png`.',
    security: bearerAuth,
    request: { params: z.object({ key: z.string() }) },
    responses: {
      200: { description: 'File contents' },
      404: errorResponse('File not found'),
    },
  });
  router.get('/content/*key', authenticate, fileController.downloadFile);
}

export default router;
