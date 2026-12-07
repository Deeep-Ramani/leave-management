import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { hashPassword } from '../../src/common/utils/password.js';

// Users are created directly in the DB so the auth rate limit (10/file) is spent on what we test.
const createUser = async (email: string) => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
  await prisma.user.create({
    data: { name: 'L', email, password: await hashPassword('password123'), roleId: role.id },
  });
};

/** One login = one device/session. */
const login = async (email: string) => {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'password123' });
  return res.body.data as { accessToken: string; refreshToken: string };
};

describe('Logout', () => {
  it('POST /auth/logout revokes the refresh token of this device only', async () => {
    const email = 'logout@example.com';
    await createUser(email);
    const phone = await login(email);
    const laptop = await login(email);

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: phone.refreshToken });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);

    const phoneRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: phone.refreshToken });
    assert.strictEqual(phoneRefresh.status, 401);

    const laptopRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: laptop.refreshToken });
    assert.strictEqual(laptopRefresh.status, 200);
  });

  it('POST /auth/logout-all kills every refresh token AND every access token', async () => {
    const email = 'logout-all@example.com';
    await createUser(email);
    const phone = await login(email);
    const laptop = await login(email);

    const res = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${laptop.accessToken}`);
    assert.strictEqual(res.status, 200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${phone.accessToken}`);
    assert.strictEqual(me.status, 401);
    assert.strictEqual(me.body.code, 'SESSION_EXPIRED');

    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: laptop.refreshToken });
    assert.strictEqual(refresh.status, 401);
  });

  it('logout-all requires authentication', async () => {
    const res = await request(app).post('/api/v1/auth/logout-all');
    assert.strictEqual(res.status, 401);
  });
});
