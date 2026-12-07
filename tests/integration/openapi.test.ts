import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Router } from 'express';
import request from 'supertest';
import { app } from '../../src/app.js';
import healthRoutes from '../../src/modules/health/health.routes.js';
import authRoutes from '../../src/modules/auth/auth.routes.js';
import departmentRoutes from '../../src/modules/department/department.routes.js';
import fileRoutes from '../../src/modules/file/file.routes.js';
import roleRoutes from '../../src/modules/role/role.routes.js';
import userRoutes from '../../src/modules/user/user.routes.js';

/**
 * Keeps the docs honest: every route a router serves must be registered in the
 * OpenAPI document (registry.registerPath in the same route file).
 * Adding a new route file? Add it to ROUTERS below.
 */
const ROUTERS: Record<string, Router> = {
  '/health': healthRoutes,
  '/api/v1/auth': authRoutes,
  '/api/v1/departments': departmentRoutes,
  '/api/v1/files': fileRoutes,
  '/api/v1/roles': roleRoutes,
  '/api/v1/users': userRoutes,
};

interface RouteLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** "GET /api/v1/departments/{id}" for every route in the router. */
const servedRoutes = (prefix: string, router: Router): string[] =>
  (router.stack as RouteLayer[])
    .filter(layer => layer.route)
    .flatMap(layer => {
      const { path, methods } = layer.route!;
      const fullPath = (prefix + (path === '/' ? '' : path)).replace(/[:*](\w+)/g, '{$1}');
      return Object.keys(methods).map(method => `${method.toUpperCase()} ${fullPath}`);
    });

describe('OpenAPI document', () => {
  it('is served at /docs/openapi.json', async () => {
    const res = await request(app).get('/docs/openapi.json');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.openapi, '3.1.0');
  });

  it('documents every route', async () => {
    const res = await request(app).get('/docs/openapi.json');
    const documented = new Set(
      Object.entries(res.body.paths as Record<string, object>).flatMap(([path, operations]) =>
        Object.keys(operations).map(method => `${method.toUpperCase()} ${path}`),
      ),
    );

    const served = Object.entries(ROUTERS).flatMap(([prefix, router]) =>
      servedRoutes(prefix, router),
    );
    assert.ok(served.length > 20, 'expected to discover the app routes');

    const missing = served.filter(route => !documented.has(route));
    assert.deepStrictEqual(missing, [], `Routes missing from OpenAPI: ${missing.join(', ')}`);
  });
});
