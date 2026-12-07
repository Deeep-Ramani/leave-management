import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Worker } from 'bullmq';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/config/database.js';
import { getQueue } from '../../src/jobs/index.js';
import { MAINTENANCE_JOBS, QUEUE_NAMES } from '../../src/jobs/job-definitions.js';
import { createWorkers } from '../../src/jobs/bullmq-workers.js';
import { tokenFor } from '../helpers/auth.js';

// Needs QUEUE_DRIVER=bullmq and a reachable Redis (CI runs a service container; locally see README).
/** End to end: a job is added to Redis, a real worker processes it, and its status is read back. */
describe('BullMQ integration', () => {
  let workers: Worker[];

  before(() => {
    assert.strictEqual(env.QUEUE_DRIVER, 'bullmq', 'run with QUEUE_DRIVER=bullmq');
    workers = createWorkers();
  });

  after(async () => {
    await Promise.all(workers.map(worker => worker.close()));
  });

  it('a queued maintenance job is completed by the worker and purges expired refresh tokens', async () => {
    const { userId } = await tokenFor('employee');
    await prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: `expired-${Date.now()}`,
        familyId: '0190a000-0000-7000-8000-000000000001',
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const queue = getQueue(QUEUE_NAMES.MAINTENANCE);
    const { jobId } = await queue.add(MAINTENANCE_JOBS.PURGE_EXPIRED_REFRESH_TOKENS, undefined);

    for (let attempt = 0; attempt < 50; attempt += 1) {
      const status = await queue.getStatus(jobId);
      assert.ok(status, 'job should exist');
      if (status.state === 'completed') {
        assert.ok((status.result as { deleted: number }).deleted >= 1);
        assert.ok(status.finishedAt);
        assert.strictEqual(await prisma.refreshToken.count({ where: { userId } }), 0);
        return;
      }
      assert.notStrictEqual(status.state, 'failed', status.failedReason ?? '');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Job did not complete in time');
  });

  it('returns null for an unknown job id', async () => {
    const status = await getQueue(QUEUE_NAMES.MAINTENANCE).getStatus('does-not-exist');
    assert.strictEqual(status, null);
  });
});
