import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { loginAs } from '../helpers/auth.js';

describe('Error codes', () => {
  it('returns ROUTE_NOT_FOUND for an unknown route', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.code, 'ROUTE_NOT_FOUND');
  });

  it('returns a resource-specific 404 for a well-formed but nonexistent department id', async () => {
    const { token } = await loginAs('admin');

    const res = await request(app)
      .get('/api/v1/departments/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${token}`);

    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.code, 'DEPARTMENT_NOT_FOUND');
  });

  it('returns AUTHENTICATION_REQUIRED for a protected route with no token', async () => {
    const res = await request(app).get('/api/v1/departments');

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'AUTHENTICATION_REQUIRED');
  });

  it('returns FORBIDDEN when a role lacks permission', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Skunkworks', code: 'SKW' });

    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.code, 'FORBIDDEN');
  });
});
