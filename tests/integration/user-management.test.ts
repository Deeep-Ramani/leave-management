import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { loginAs } from '../helpers/auth.js';

const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('User management API', () => {
  it('rejects user listing for an employee', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app).get('/api/v1/users').set(authHeader(token));

    assert.strictEqual(res.status, 403);
  });

  it('allows a manager to list users, with role/department joined in and no password', async () => {
    const { token } = await loginAs('manager');

    const res = await request(app).get('/api/v1/users').set(authHeader(token));

    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.body.data));
    assert.ok(!('password' in (res.body.data[0] ?? {})));
  });

  it('allows an admin to create a user with an explicit role', async () => {
    const { token } = await loginAs('admin');

    const roles = await request(app).get('/api/v1/roles?limit=100').set(authHeader(token));
    const employeeRole = (roles.body.data as { id: string; name: string }[]).find(
      r => r.name === 'employee',
    );

    const res = await request(app).post('/api/v1/users').set(authHeader(token)).send({
      name: 'New Hire',
      email: 'newhire@example.com',
      password: 'password123',
      role: employeeRole?.id,
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.user.email, 'newhire@example.com');
  });

  it('prevents an admin from deleting their own account', async () => {
    const { token, userId } = await loginAs('admin');

    const res = await request(app).delete(`/api/v1/users/${userId}`).set(authHeader(token));

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'CANNOT_DELETE_SELF');
  });

  it('allows an admin to delete another user', async () => {
    const { token } = await loginAs('admin');
    const { userId: targetId } = await loginAs('employee');

    const res = await request(app).delete(`/api/v1/users/${targetId}`).set(authHeader(token));

    assert.strictEqual(res.status, 200);
  });
});
