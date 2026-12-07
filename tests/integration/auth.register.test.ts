import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('POST /api/v1/auth/register', () => {
  it('registers a new user with the default "employee" role', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Jane Doe', email: 'jane@example.com', password: 'password123' });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.user.email, 'jane@example.com');
    assert.strictEqual(res.body.data.user.role.name, 'employee');
    assert.ok(res.body.data.accessToken);
    assert.ok(res.body.data.refreshToken);
    assert.ok(!('password' in res.body.data.user));
  });

  it('rejects a duplicate email', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'dup@example.com', password: 'password123' });

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'B', email: 'dup@example.com', password: 'password123' });

    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'USER_ALREADY_EXISTS');
  });

  it('treats emails case-insensitively (no duplicate accounts by casing)', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Case', email: 'Case.User@Example.com', password: 'password123' });

    const duplicate = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Case', email: '  case.user@example.COM ', password: 'password123' });
    assert.strictEqual(duplicate.status, 409);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'CASE.USER@EXAMPLE.COM', password: 'password123' });
    assert.strictEqual(login.status, 200);
    assert.strictEqual(login.body.data.user.email, 'case.user@example.com');
  });

  it('rejects an invalid email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: 'password123' });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'VALIDATION_ERROR');
  });

  it('rejects a password shorter than 8 characters', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'short@example.com', password: 'short' });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'VALIDATION_ERROR');
  });
});
