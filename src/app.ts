import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { buildOpenApiDocument } from './config/swagger.js';
import { BODY_SIZE_LIMIT } from './common/constants/app.constants.js';
import { errorHandler, notFoundHandler } from './common/middlewares/error.middleware.js';
import { globalRateLimiter } from './common/middlewares/rate-limit.middleware.js';
import { requestContext } from './common/middlewares/request-context.middleware.js';
import healthRoutes from './modules/health/health.routes.js';
import apiRoutes from './routes/index.js';

/**
 * Middleware order matters:
 *  1. request id + request log      4. health (before the rate limiter — probes must never be throttled)
 *  2. security headers + CORS       5. rate limit → body parsing → docs → API routes
 *  3. trust proxy (real client IP)  6. 404 → error handler (always last)
 */
export const createApp = (): Express => {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(requestContext);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN }));

  app.use('/health', healthRoutes);

  app.use(globalRateLimiter);
  app.use(express.json({ limit: BODY_SIZE_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: BODY_SIZE_LIMIT }));

  app.use('/api', apiRoutes);

  if (env.ENABLE_DOCS) {
    const document = buildOpenApiDocument();
    app.get('/docs/openapi.json', (_req, res) => {
      res.json(document);
    });
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(document));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export const app = createApp();
