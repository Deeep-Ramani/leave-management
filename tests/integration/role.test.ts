import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { loginAs } from '../helpers/auth.js';

const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Roles API', () => {
  it('lists the seeded roles with a live user count', async () => {
    const { token } = await loginAs('admin');

    const res = await request(app).get('/api/v1/roles?limit=100').set(authHeader(token));

    assert.strictEqual(res.status, 200);
    const admin = (res.body.data as { name: string; userCount: number }[]).find(
      r => r.name === 'admin',
    );
    assert.ok(admin);
    assert.ok(admin.userCount >= 1);
  });

  it('rejects role creation for a non-admin', async () => {
    const { token } = await loginAs('manager');

    const res = await request(app)
      .post('/api/v1/roles')
      .set(authHeader(token))
      .send({ name: 'admin' });

    assert.strictEqual(res.status, 403);
  });

  it('rejects creating a role that already exists', async () => {
    const { token } = await loginAs('admin');

    const res = await request(app)
      .post('/api/v1/roles')
      .set(authHeader(token))
      .send({ name: 'admin' });

    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'ROLE_ALREADY_EXISTS');
  });

  it('rejects deleting a role that is still assigned to users', async () => {
    const { token } = await loginAs('admin');

    const roles = await request(app).get('/api/v1/roles?limit=100').set(authHeader(token));
    const adminRole = (roles.body.data as { id: string; name: string }[]).find(
      r => r.name === 'admin',
    );

    const res = await request(app).delete(`/api/v1/roles/${adminRole?.id}`).set(authHeader(token));

    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'ROLE_IN_USE');
  });
});
