import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';

describe('Single-device login', () => {
  before(() => {
    env.SINGLE_DEVICE_LOGIN = true;
  });

  after(() => {
    env.SINGLE_DEVICE_LOGIN = false;
  });

  it('revokes a previous session once a new login happens', async () => {
    const email = 'single-device@example.com';
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'SD', email, password: 'password123' });

    const firstLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'password123' });
    const firstAccessToken = firstLogin.body.data.accessToken as string;

    const meBeforeSecondLogin = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);
    assert.strictEqual(meBeforeSecondLogin.status, 200);

    // A second login bumps tokenVersion, invalidating every token issued by the first.
    await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });

    const meAfterSecondLogin = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);
    assert.strictEqual(meAfterSecondLogin.status, 401);
    assert.strictEqual(meAfterSecondLogin.body.code, 'SESSION_EXPIRED');
  });
});
