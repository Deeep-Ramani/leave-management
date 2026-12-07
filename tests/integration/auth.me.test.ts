import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('GET /api/v1/auth/me', () => {
  it('returns the authenticated user', async () => {
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Me', email: 'me@example.com', password: 'password123' });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${registered.body.data.accessToken as string}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.user.email, 'me@example.com');
    assert.ok(!('password' in res.body.data.user));
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/v1/auth/me');

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'AUTHENTICATION_REQUIRED');
  });

  it('rejects a malformed bearer token', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer garbage');

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'INVALID_ACCESS_TOKEN');
  });
});
