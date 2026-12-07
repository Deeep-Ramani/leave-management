import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';

const register = (email: string, password = 'password123') =>
  request(app).post('/api/v1/auth/register').send({ name: 'Login Test', email, password });

describe('POST /api/v1/auth/login', () => {
  it('logs in with valid credentials', async () => {
    await register('login@example.com');

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'password123' });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.user.email, 'login@example.com');
    assert.ok(res.body.data.accessToken);
    assert.ok(res.body.data.refreshToken);
  });

  it('rejects an unknown email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nope@example.com', password: 'password123' });

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'INVALID_CREDENTIALS');
  });

  it('rejects a wrong password', async () => {
    await register('wrongpass@example.com');

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'wrongpass@example.com', password: 'not-the-password' });

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'INVALID_CREDENTIALS');
  });
});
