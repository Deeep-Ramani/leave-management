import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidCron, matchesCron } from '../../src/jobs/cron.js';

const at = (iso: string) => new Date(iso);

describe('jobs/cron', () => {
  it('matches a daily time in UTC', () => {
    assert.ok(matchesCron('30 3 * * *', at('2026-05-04T03:30:00Z')));
    assert.ok(!matchesCron('30 3 * * *', at('2026-05-04T03:31:00Z')));
    assert.ok(!matchesCron('30 3 * * *', at('2026-05-04T04:30:00Z')));
    assert.ok(matchesCron('0 0 * * *', at('2026-05-04T00:00:59Z')));
  });

  it('supports lists, steps, day-of-week and month', () => {
    assert.ok(matchesCron('0,30 * * * *', at('2026-05-04T10:30:00Z')));
    assert.ok(matchesCron('*/15 * * * *', at('2026-05-04T10:45:00Z')));
    assert.ok(!matchesCron('*/15 * * * *', at('2026-05-04T10:50:00Z')));
    assert.ok(matchesCron('0 9 * * 1', at('2026-05-04T09:00:00Z'))); // Monday
    assert.ok(!matchesCron('0 9 * * 1', at('2026-05-05T09:00:00Z')));
    assert.ok(matchesCron('0 0 1 5 *', at('2026-05-01T00:00:00Z')));
  });

  it('rejects patterns it cannot evaluate', () => {
    assert.strictEqual(isValidCron('* * * *'), false);
    assert.strictEqual(isValidCron('1-5 * * * *'), false);
    assert.strictEqual(isValidCron('@daily'), false);
    assert.throws(() => matchesCron('MON * * * *', new Date()), /Unsupported cron pattern/);
  });
});
