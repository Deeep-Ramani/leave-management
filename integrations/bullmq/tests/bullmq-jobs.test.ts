import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Worker } from 'bullmq';
import request from 'supertest';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { createWorkers } from '../../src/jobs/bullmq-workers.js';
import { loginAs } from '../helpers/auth.js';

// Needs QUEUE_DRIVER=bullmq and a reachable Redis (CI runs a service container; locally see README).
/** End to end: API adds the job to Redis, a real worker processes it, the API reads the result. */
describe('BullMQ integration', () => {
  let workers: Worker[];

  before(() => {
    assert.strictEqual(env.QUEUE_DRIVER, 'bullmq', 'run with QUEUE_DRIVER=bullmq');
    workers = createWorkers();
  });

  after(async () => {
    await Promise.all(workers.map(worker => worker.close()));
  });

  it('a queued report is completed by the worker and readable through the status endpoint', async () => {
    const { token } = await loginAs('manager');
    const queued = await request(app)
      .post('/api/v1/reports/departments')
      .set('Authorization', `Bearer ${token}`);
    assert.strictEqual(queued.status, 202);
    const jobId = queued.body.data.jobId as string;

    for (let attempt = 0; attempt < 50; attempt += 1) {
      const res = await request(app)
        .get(`/api/v1/reports/${jobId}`)
        .set('Authorization', `Bearer ${token}`);
      if (res.body.data.state === 'completed') {
        assert.ok(Array.isArray(res.body.data.result));
        assert.ok(res.body.data.finishedAt);
        return;
      }
      assert.notStrictEqual(res.body.data.state, 'failed', res.body.data.failedReason);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Job did not complete in time');
  });

  it('returns 404 JOB_NOT_FOUND for an unknown job id', async () => {
    const { token } = await loginAs('admin');
    const res = await request(app)
      .get('/api/v1/reports/does-not-exist')
      .set('Authorization', `Bearer ${token}`);
    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.code, 'JOB_NOT_FOUND');
  });
});
