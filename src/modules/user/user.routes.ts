import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import * as userController from './user.controller.js';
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
  createUserSchema,
  listUserQuerySchema,
  updateUserSchema,
  userSchema,
} from './user.validation.js';

const router = Router();
const tags = ['Users'];
const userData = z.object({ user: userSchema });

// Every user route needs admin/manager + users:read; writes add stricter checks below.
router.use(authenticate, authorize('admin', 'manager'), requirePermission(PERMISSIONS.USERS_READ));

registry.registerPath({
  method: 'get',
  path: '/api/v1/users',
  tags,
  summary: 'List users (paginated), with role + department joined in (admin/manager only)',
  security: bearerAuth,
  request: { query: listUserQuerySchema.query },
  responses: {
    200: paginatedResponse('Paginated user list', userSchema),
    403: errorResponse('Insufficient role'),
  },
});
router.get('/', validate(listUserQuerySchema), userController.list);

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{id}',
  tags,
  summary: 'Get a user by id, role and department included (admin/manager only)',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('User found', userData),
    404: errorResponse('User not found'),
  },
});
router.get('/:id', validate({ params: uuidParamSchema }), userController.getById);

registry.registerPath({
  method: 'post',
  path: '/api/v1/users',
  tags,
  summary: 'Create a user with an explicit role/department (admin only)',
  security: bearerAuth,
  request: { body: jsonBody(createUserSchema.body) },
  responses: {
    201: successResponse('User created', userData),
    400: errorResponse('Validation error'),
    403: errorResponse('Admin role required'),
    409: errorResponse('Email already in use'),
  },
});
router.post(
  '/',
  authorize('admin'),
  requirePermission(PERMISSIONS.USERS_WRITE),
  validate(createUserSchema),
  userController.create,
);

registry.registerPath({
  method: 'patch',
  path: '/api/v1/users/{id}',
  tags,
  summary: "Update a user's profile/role/department/status (admin only)",
  security: bearerAuth,
  request: { params: uuidParamSchema, body: jsonBody(updateUserSchema.body) },
  responses: {
    200: successResponse('User updated', userData),
    400: errorResponse('Validation error'),
    403: errorResponse('Admin role required'),
    404: errorResponse('User not found'),
  },
});
router.patch(
  '/:id',
  authorize('admin'),
  requirePermission(PERMISSIONS.USERS_WRITE),
  validate({ params: uuidParamSchema, body: updateUserSchema.body }),
  userController.update,
);

registry.registerPath({
  method: 'delete',
  path: '/api/v1/users/{id}',
  tags,
  summary: 'Delete a user (admin only, cannot delete your own account)',
  security: bearerAuth,
  request: { params: uuidParamSchema },
  responses: {
    200: successResponse('User deleted'),
    400: errorResponse('Cannot delete your own account'),
    403: errorResponse('Admin role required'),
    404: errorResponse('User not found'),
  },
});
router.delete(
  '/:id',
  authorize('admin'),
  requirePermission(PERMISSIONS.USERS_DELETE),
  validate({ params: uuidParamSchema }),
  userController.remove,
);

export default router;
