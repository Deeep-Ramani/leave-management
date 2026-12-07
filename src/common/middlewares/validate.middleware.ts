import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export const validate =
  (schemas: ValidationSchemas) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.query) {
        const query = schemas.query.parse(req.query);
        // Express 5 makes `req.query` a getter that re-parses the URL's querystring on
        // every access instead of caching it, so `Object.assign(req.query, query)` would
        // silently mutate a throwaway object — the parsed defaults/coercions (page, limit,
        // ...) would never reach the controller. Replacing the getter with a plain,
        // writable value property makes every later `req.query` read return this same
        // validated object.
        Object.defineProperty(req, 'query', {
          value: query,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      if (schemas.params) Object.assign(req.params, schemas.params.parse(req.params));
      next();
    } catch (err) {
      next(err);
    }
  };
