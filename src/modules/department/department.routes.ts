import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import * as departmentController from './department.controller.js';
import { authenticate } from '../../common/middlewares/auth.middleware.js';
import { authorize, requirePermission } from '../../common/middlewares/rbac.middleware.js';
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
import {
  createDepartmentSchema,
  departmentListItemSchema,
  departmentSchema,
  listDepartmentQuerySchema,
  updateDepartmentSchema,
} from './department.validation.js';

/*
 * Route template: each endpoint = one OpenAPI registration (docs) + one router line.
 * Both use the SAME Zod schemas, so /docs always matches what validate() enforces.
 * Middleware order: authenticate → authorize/requirePermission → validate → controller.
 */

const router = Router();
const tags = ['Departments'];
const departmentData = z.object({ department: departmentSchema });

router.use(authenticate);

registry.registerPath({
  method: 'get',
  path: '/api/v1/departments',
  tags,
  summary: 'List departments (paginated), with manager + member count joined in',
  security: bearerAuth,
  request: { query: listDepartmentQuerySchema.query },
  responses: {
    200: paginatedResponse('Paginated department list', departmentListItemSchema),
    401: errorResponse('Not authenticated'),
  },
});
router.get('/', validate(listDepartmentQuerySchema), departmentController.list);

registry.registerPath({
  method: 'get',
  path: '/api/v1/departments/{id}',
  tags,
  summary: 'Get a department by id (manager included)',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('Department found', departmentData),
    404: errorResponse('Department not found'),
  },
});
router.get('/:id', validate({ params: uuidParamSchema }), departmentController.getById);

registry.registerPath({
  method: 'post',
  path: '/api/v1/departments',
  tags,
  summary: 'Create a department (admin/manager only)',
  security: bearerAuth,
  request: { body: jsonBody(createDepartmentSchema.body) },
  responses: {
    201: successResponse('Department created', departmentData),
    400: errorResponse('Validation error'),
    403: errorResponse('Insufficient role'),
    409: errorResponse('Name or code already in use'),
  },
});
router.post(
  '/',
  authorize('admin', 'manager'),
  requirePermission(PERMISSIONS.DEPARTMENTS_WRITE),
  validate(createDepartmentSchema),
  departmentController.create,
);

registry.registerPath({
  method: 'patch',
  path: '/api/v1/departments/{id}',
  tags,
  summary: 'Update a department (admin/manager only)',
  security: bearerAuth,
  request: { params: uuidParamSchema, body: jsonBody(updateDepartmentSchema.body) },
  responses: {
    200: successResponse('Department updated', departmentData),
    400: errorResponse('Validation error'),
    403: errorResponse('Insufficient role'),
    404: errorResponse('Department not found'),
  },
});
router.patch(
  '/:id',
  authorize('admin', 'manager'),
  requirePermission(PERMISSIONS.DEPARTMENTS_WRITE),
  validate({ params: uuidParamSchema, body: updateDepartmentSchema.body }),
  departmentController.update,
);

registry.registerPath({
  method: 'delete',
  path: '/api/v1/departments/{id}',
  tags,
  summary: 'Delete a department (admin only) — rejected while it still has members',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('Department deleted'),
    403: errorResponse('Admin role required'),
    404: errorResponse('Department not found'),
    409: errorResponse('Department still has members'),
  },
});
router.delete(
  '/:id',
  authorize('admin'),
  requirePermission(PERMISSIONS.DEPARTMENTS_DELETE),
  validate({ params: uuidParamSchema }),
  departmentController.remove,
);

export default router;
