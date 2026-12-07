import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { loginAs } from '../helpers/auth.js';

const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Departments API', () => {
  it('creates a department (manager allowed) and rejects a duplicate code', async () => {
    const { token } = await loginAs('manager');

    const created = await request(app)
      .post('/api/v1/departments')
      .set(authHeader(token))
      .send({ name: 'Engineering', code: 'ENG', budget: 500000 });

    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.body.data.department.budget, 500000);
    assert.strictEqual(created.body.data.department.code, 'ENG');

    const duplicate = await request(app)
      .post('/api/v1/departments')
      .set(authHeader(token))
      .send({ name: 'Engineering Two', code: 'ENG' });

    assert.strictEqual(duplicate.status, 409);
    assert.strictEqual(duplicate.body.code, 'DEPARTMENT_ALREADY_EXISTS');
  });

  it('rejects department creation for an employee', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/departments')
      .set(authHeader(token))
      .send({ name: 'Sales', code: 'SLS' });

    assert.strictEqual(res.status, 403);
  });

  it('lists departments with a live member count, and returns one by id', async () => {
    const { token, userId } = await loginAs('manager');

    const dept = await request(app)
      .post('/api/v1/departments')
      .set(authHeader(token))
      .send({ name: 'Product', code: 'PRD' });
    const departmentId = dept.body.data.department.id as string;
    await prisma.user.update({ where: { id: userId }, data: { departmentId } });

    const list = await request(app).get('/api/v1/departments').set(authHeader(token));
    const productDept = (list.body.data as { id: string; memberCount: number }[]).find(
      d => d.id === departmentId,
    );
    assert.strictEqual(productDept?.memberCount, 1);

    const single = await request(app)
      .get(`/api/v1/departments/${departmentId}`)
      .set(authHeader(token));
    assert.strictEqual(single.status, 200);
    assert.strictEqual(single.body.data.department.name, 'Product');
  });

  it('rejects deleting a department that still has members', async () => {
    const { token, userId } = await loginAs('admin');

    const dept = await request(app)
      .post('/api/v1/departments')
      .set(authHeader(token))
      .send({ name: 'Finance', code: 'FIN' });
    const departmentId = dept.body.data.department.id as string;
    await prisma.user.update({ where: { id: userId }, data: { departmentId } });

    const res = await request(app)
      .delete(`/api/v1/departments/${departmentId}`)
      .set(authHeader(token));

    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'DEPARTMENT_IN_USE');
  });
});
