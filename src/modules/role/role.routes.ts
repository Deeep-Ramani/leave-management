import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import * as roleController from './role.controller.js';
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
  createRoleSchema,
  listRoleQuerySchema,
  roleSchema,
  roleWithCountSchema,
  updateRoleSchema,
} from './role.validation.js';

const router = Router();
const tags = ['Roles'];

router.use(authenticate);

registry.registerPath({
  method: 'get',
  path: '/api/v1/roles',
  tags,
  summary: 'List roles (paginated), with a live count of users per role',
  security: bearerAuth,
  request: { query: listRoleQuerySchema.query },
  responses: {
    200: paginatedResponse('Paginated role list', roleWithCountSchema),
    401: errorResponse('Not authenticated'),
  },
});
router.get('/', validate(listRoleQuerySchema), roleController.list);

registry.registerPath({
  method: 'get',
  path: '/api/v1/roles/{id}',
  tags,
  summary: 'Get a role by id, with its current user count',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('Role found', z.object({ role: roleWithCountSchema })),
    404: errorResponse('Role not found'),
  },
});
router.get('/:id', validate({ params: uuidParamSchema }), roleController.getById);

registry.registerPath({
  method: 'post',
  path: '/api/v1/roles',
  tags,
  summary: 'Create a role (admin only)',
  security: bearerAuth,
  request: { body: jsonBody(createRoleSchema.body) },
  responses: {
    201: successResponse('Role created', z.object({ role: roleSchema })),
    400: errorResponse('Validation error'),
    403: errorResponse('Admin role required'),
    409: errorResponse('Role already exists'),
  },
});
router.post(
  '/',
  authorize('admin'),
  requirePermission(PERMISSIONS.ROLES_WRITE),
  validate(createRoleSchema),
  roleController.create,
);

registry.registerPath({
  method: 'patch',
  path: '/api/v1/roles/{id}',
  tags,
  summary: 'Update a role (admin only)',
  security: bearerAuth,
  request: { params: uuidParamSchema, body: jsonBody(updateRoleSchema.body) },
  responses: {
    200: successResponse('Role updated', z.object({ role: roleSchema })),
    400: errorResponse('Validation error'),
    403: errorResponse('Admin role required'),
    404: errorResponse('Role not found'),
  },
});
router.patch(
  '/:id',
  authorize('admin'),
  requirePermission(PERMISSIONS.ROLES_WRITE),
  validate({ params: uuidParamSchema, body: updateRoleSchema.body }),
  roleController.update,
);

registry.registerPath({
  method: 'delete',
  path: '/api/v1/roles/{id}',
  tags,
  summary: 'Delete a role (admin only) — rejected while any user still holds it',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('Role deleted'),
    403: errorResponse('Admin role required'),
    404: errorResponse('Role not found'),
    409: errorResponse('Role is still assigned to users'),
  },
});
router.delete(
  '/:id',
  authorize('admin'),
  requirePermission(PERMISSIONS.ROLES_DELETE),
  validate({ params: uuidParamSchema }),
  roleController.remove,
);

export default router;
