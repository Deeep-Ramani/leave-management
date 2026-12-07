import { Router } from 'express';
import { z } from 'zod';
import * as healthController from './health.controller.js';
import { errorResponse, registry, successResponse } from '../../common/utils/openapi.js';

/** Unversioned — load balancers and orchestrators need stable paths. */
const router = Router();
const tags = ['Health'];

registry.registerPath({
  method: 'get',
  path: '/health/live',
  tags,
  summary: 'Liveness — the process is running (no dependency checks)',
  responses: {
    200: successResponse('Alive', z.object({ status: z.literal('ok'), uptimeSeconds: z.number() })),
  },
});
router.get('/live', healthController.live);

const readinessData = z.object({
  status: z.enum(['ok', 'degraded']),
  uptimeSeconds: z.number(),
  timestamp: z.iso.datetime(),
  postgres: z.enum(['connected', 'disconnected']),
  redis: z.enum(['connected', 'disconnected', 'disabled']),
});

registry.registerPath({
  method: 'get',
  path: '/health/ready',
  tags,
  summary:
    'Readiness — Postgres (and Redis, when RATE_LIMIT_STORE=redis or QUEUE_DRIVER=bullmq) are reachable',
  responses: {
    200: successResponse('Ready', readinessData),
    503: errorResponse('A dependency is down (details in `data`)'),
  },
});
router.get('/ready', healthController.ready);

registry.registerPath({
  method: 'get',
  path: '/health',
  tags,
  summary: 'Alias of /health/ready, kept for existing load-balancer configs',
  deprecated: true,
  responses: {
    200: successResponse('Ready', readinessData),
    503: errorResponse('A dependency is down (details in `data`)'),
  },
});
router.get('/', healthController.ready);

export default router;
