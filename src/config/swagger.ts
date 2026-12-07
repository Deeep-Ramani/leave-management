import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { registry } from '../common/utils/openapi.js';
import { env } from './env.js';

/**
 * Builds the OpenAPI 3.1 document from everything the route files registered.
 * Must be called after the routes are imported (app.ts does this).
 */
export const buildOpenApiDocument = () =>
  new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Backend Boilerplate API',
      version: '1.0.0',
      description:
        'Express + TypeScript + Zod + Prisma + PostgreSQL. ' +
        'Every response uses the same envelope: `{ success, statusCode, message, data }` ' +
        'or `{ success: false, statusCode, code, message, errors? }`.',
    },
    servers: [{ url: `http://localhost:${String(env.PORT)}` }],
  });
