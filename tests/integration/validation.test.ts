import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { loginAs } from '../helpers/auth.js';

describe('Request validation', () => {
  it('rejects an invalid request body with a VALIDATION_ERROR code', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ email: 'not-an-email' });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'VALIDATION_ERROR');
  });

  it('returns field-level details in `errors`', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ email: 'not-an-email' });

    const paths = (res.body.errors as { path: string }[]).map(error => error.path);
    assert.ok(paths.includes('email'));
    assert.ok(paths.includes('password'));
  });

  it('rejects a malformed JSON body with 400 MALFORMED_JSON (not 500)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken');

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'MALFORMED_JSON');
  });

  it('returns 404 ROUTE_NOT_FOUND in the standard envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.success, false);
    assert.strictEqual(res.body.code, 'ROUTE_NOT_FOUND');
  });

  it('rejects a non-UUID path param', async () => {
    const { token } = await loginAs('admin');

    const res = await request(app)
      .get('/api/v1/departments/not-a-uuid')
      .set('Authorization', `Bearer ${token}`);

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'VALIDATION_ERROR');
  });

  it('rejects an out-of-range pagination limit', async () => {
    const { token } = await loginAs('admin');

    const res = await request(app)
      .get('/api/v1/departments?limit=500')
      .set('Authorization', `Bearer ${token}`);

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'VALIDATION_ERROR');
  });
});
