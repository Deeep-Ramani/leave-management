import { OpenAPIRegistry, type RouteConfig } from '@asteasolutions/zod-to-openapi';
import { z, type ZodType } from 'zod';

/**
 * Contract-first API docs: routes register their OpenAPI path here using the SAME
 * Zod schemas that `validate()` uses, so the docs can never drift from the real
 * validation. config/swagger.ts turns the registry into the document served at /docs.
 */
export const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

/** Add to `registerPath({ security })` for routes behind `authenticate`. */
export const bearerAuth: RouteConfig['security'] = [{ bearerAuth: [] }];

const paginationMetaSchema = z
  .object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  })
  .meta({ id: 'PaginationMeta' });

const errorResponseSchema = z
  .object({
    success: z.literal(false),
    statusCode: z.number().int(),
    code: z.string().meta({ example: 'VALIDATION_ERROR' }),
    message: z.string(),
    errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    requestId: z.string().optional(),
  })
  .meta({ id: 'ErrorResponse' });

const json = (schema: ZodType) => ({ content: { 'application/json': { schema } } });

/** Documents the success envelope `{ success, statusCode, message, data }` around `data`. */
export const successResponse = (description: string, data: ZodType = z.null()) => ({
  description,
  ...json(
    z.object({
      success: z.literal(true),
      statusCode: z.number().int(),
      message: z.string(),
      data,
    }),
  ),
});

/** Same as successResponse, plus `meta` for paginated lists. */
export const paginatedResponse = (
  description: string,
  item: ZodType,
  extraMeta = z.object({}),
) => ({
  description,
  ...json(
    z.object({
      success: z.literal(true),
      statusCode: z.number().int(),
      message: z.string(),
      data: z.array(item),
      meta: paginationMetaSchema.extend(extraMeta.shape),
    }),
  ),
});

export const errorResponse = (description: string) => ({
  description,
  ...json(errorResponseSchema),
});

/** Request body helper: `request: { body: jsonBody(createUserSchema.body) }`. */
export const jsonBody = (schema: ZodType) => ({ required: true, ...json(schema) });
