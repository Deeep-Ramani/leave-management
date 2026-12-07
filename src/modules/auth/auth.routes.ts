import { Router } from 'express';
import { z } from 'zod';
import * as authController from './auth.controller.js';
import { authenticate } from '../../common/middlewares/auth.middleware.js';
import { authRateLimiter } from '../../common/middlewares/rate-limit.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import {
  bearerAuth,
  errorResponse,
  jsonBody,
  registry,
  successResponse,
} from '../../common/utils/openapi.js';
import {
  authSessionSchema,
  authTokensSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
} from './auth.validation.js';
import { userSchema } from '../../common/validations/user.schema.js';

const router = Router();
const tags = ['Auth'];

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/register',
  tags,
  summary: 'Register a new user (gets the default "employee" role)',
  request: { body: jsonBody(registerSchema.body) },
  responses: {
    201: successResponse('Registered — returns the user and a token pair', authSessionSchema),
    400: errorResponse('Validation error'),
    409: errorResponse('Email already registered'),
    429: errorResponse('Too many attempts'),
  },
});
router.post('/register', authRateLimiter, validate(registerSchema), authController.register);

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/login',
  tags,
  summary: 'Log in with email + password',
  request: { body: jsonBody(loginSchema.body) },
  responses: {
    200: successResponse('Logged in — returns the user and a token pair', authSessionSchema),
    401: errorResponse('Invalid email or password'),
    403: errorResponse('Account deactivated'),
    429: errorResponse('Too many attempts'),
  },
});
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/refresh',
  tags,
  summary: 'Exchange a refresh token for a new token pair (the old refresh token stops working)',
  request: { body: jsonBody(refreshTokenSchema.body) },
  responses: {
    200: successResponse('New token pair', authTokensSchema),
    401: errorResponse('Invalid, expired or already-used refresh token'),
  },
});
router.post('/refresh', authRateLimiter, validate(refreshTokenSchema), authController.refreshToken);

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags,
  summary: 'Log out this device (revokes the refresh token and its rotations)',
  request: { body: jsonBody(refreshTokenSchema.body) },
  responses: { 200: successResponse('Logged out') },
});
router.post('/logout', authRateLimiter, validate(refreshTokenSchema), authController.logout);

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout-all',
  tags,
  summary: 'Log out every device (revokes all refresh tokens and all access tokens)',
  security: bearerAuth,
  responses: {
    200: successResponse('Logged out everywhere'),
    401: errorResponse('Not authenticated'),
  },
});
router.post('/logout-all', authenticate, authController.logoutAll);

registry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  tags,
  summary: 'Get the currently authenticated user',
  security: bearerAuth,
  responses: {
    200: successResponse('Current user', z.object({ user: userSchema })),
    401: errorResponse('Not authenticated'),
  },
});
router.get('/me', authenticate, authController.me);

export default router;
