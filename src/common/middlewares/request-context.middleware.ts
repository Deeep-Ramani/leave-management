import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../config/logger.js';
import { runWithRequestContext } from '../utils/request-context.js';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[\w-]{1,100}$/;

/**
 * First middleware in app.ts:
 *  1. gives every request an id (reuses a valid incoming `x-request-id` from a proxy/client)
 *  2. returns it in the `x-request-id` response header
 *  3. runs the rest of the request inside the request context, so all logs include it
 *  4. writes one `http` log line when the response finishes
 */
export const requestContext = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.get(REQUEST_ID_HEADER);
  req.id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, req.id);

  const startedAt = process.hrtime.bigint();

  runWithRequestContext({ requestId: req.id }, () => {
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      logger.http(`${req.method} ${req.originalUrl} ${res.statusCode}`, {
        method: req.method,
        url: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs),
      });
    });
    next();
  });
};
