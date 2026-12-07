import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';

describe('Health endpoints', () => {
  it('GET /health/live is always 200 (process up)', async () => {
    const res = await request(app).get('/health/live');

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.status, 'ok');
  });

  it('GET /health/ready reports Postgres connected, and Redis only when it is in use', async () => {
    const res = await request(app).get('/health/ready');

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.status, 'ok');
    assert.strictEqual(res.body.data.postgres, 'connected');
    // Redis is an optional integration: core readiness does not depend on it.
    assert.strictEqual(res.body.data.redis, env.REDIS_IN_USE ? 'connected' : 'disabled');
    assert.ok(typeof res.body.data.uptimeSeconds === 'number');
  });

  it('every response carries an x-request-id header (and reuses a valid incoming one)', async () => {
    const generated = await request(app).get('/health/live');
    assert.ok(generated.headers['x-request-id']);

    const forwarded = await request(app).get('/health/live').set('x-request-id', 'trace-abc-123');
    assert.strictEqual(forwarded.headers['x-request-id'], 'trace-abc-123');
  });
});
