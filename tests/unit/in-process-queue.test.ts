import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InProcessQueue } from '../../src/jobs/in-process-queue.js';
import type { JobContext } from '../../src/jobs/job-queue.interface.js';

const waitFor = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('condition not met in time');
};

describe('InProcessQueue', () => {
  it('add() returns before the handler runs, then the job completes with its result', async () => {
    const calls: JobContext<{ n: number }>[] = [];
    const queue = new InProcessQueue<{ n: number }>('t', async job => {
      calls.push(job);
      return { doubled: job.data.n * 2 };
    });

    const { jobId } = await queue.add('double', { n: 21 });
    assert.strictEqual(calls.length, 0, 'handler must not run synchronously');
    assert.strictEqual((await queue.getStatus(jobId))?.state, 'waiting');

    await waitFor(async () => (await queue.getStatus(jobId))?.state === 'completed');
    const status = await queue.getStatus(jobId);
    assert.deepStrictEqual(status?.result, { doubled: 42 });
    assert.strictEqual(status?.attemptsMade, 1);
    assert.ok(status?.finishedAt);
    assert.deepStrictEqual(calls[0], { id: jobId, name: 'double', data: { n: 21 } });
    await queue.close();
  });

  it('retries a failing job and completes once the handler succeeds', async () => {
    let attempts = 0;
    const queue = new InProcessQueue<null>(
      't',
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error('flaky');
        return 'ok';
      },
      { attempts: 3, backoffMs: 1 },
    );

    const { jobId } = await queue.add('x', null);
    await waitFor(async () => (await queue.getStatus(jobId))?.state === 'completed');
    assert.strictEqual((await queue.getStatus(jobId))?.attemptsMade, 3);
    await queue.close();
  });

  it('marks the job failed with the reason after the last attempt', async () => {
    const queue = new InProcessQueue<null>(
      't',
      async () => {
        throw new Error('always broken');
      },
      { attempts: 2, backoffMs: 1 },
    );

    const { jobId } = await queue.add('x', null);
    await waitFor(async () => (await queue.getStatus(jobId))?.state === 'failed');
    const status = await queue.getStatus(jobId);
    assert.strictEqual(status?.failedReason, 'always broken');
    assert.strictEqual(status?.attemptsMade, 2);
    await queue.close();
  });

  it('returns null for an unknown job', async () => {
    const queue = new InProcessQueue<null>('t', async () => null);
    assert.strictEqual(await queue.getStatus('nope'), null);
    await queue.close();
  });

  it('fires a due schedule once per matching minute', async () => {
    const seen: string[] = [];
    const queue = new InProcessQueue<null>('t', async job => {
      seen.push(job.name);
    });
    await queue.schedule({ id: 'nightly', pattern: '30 3 * * *', jobName: 'purge' });

    await queue.runDueSchedules(new Date('2026-05-04T03:29:30Z')); // not due
    await queue.runDueSchedules(new Date('2026-05-04T03:30:05Z')); // due
    await queue.runDueSchedules(new Date('2026-05-04T03:30:35Z')); // same minute: no duplicate
    await waitFor(() => Promise.resolve(seen.length >= 1));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepStrictEqual(seen, ['purge']);

    await queue.runDueSchedules(new Date('2026-05-05T03:30:05Z')); // next day fires again
    await waitFor(() => Promise.resolve(seen.length === 2));
    await queue.close();
  });

  it('rejects a schedule pattern it cannot evaluate', async () => {
    const queue = new InProcessQueue<null>('t', async () => null);
    await assert.rejects(
      queue.schedule({ id: 'x', pattern: '@daily', jobName: 'y' }),
      /Unsupported cron pattern/,
    );
    await queue.close();
  });

  it('close() waits for a running job', async () => {
    let finished = false;
    const queue = new InProcessQueue<null>('t', async () => {
      await new Promise(resolve => setTimeout(resolve, 30));
      finished = true;
    });
    await queue.add('slow', null);
    await new Promise(resolve => setImmediate(resolve));
    await queue.close();
    assert.strictEqual(finished, true);
  });
});
