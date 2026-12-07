import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countWorkingDays,
  monthRange,
  rangesOverlap,
  toIsoDate,
  toUtcDate,
} from '../../src/modules/leave/leave-days.js';

describe('countWorkingDays', () => {
  it('counts Monday to Friday as 5 days', () => {
    // 2026-12-07 is a Monday.
    assert.strictEqual(countWorkingDays(toUtcDate('2026-12-07'), toUtcDate('2026-12-11'), []), 5);
  });

  it('skips the weekend inside a range (Thu to Tue = 4 days)', () => {
    assert.strictEqual(countWorkingDays(toUtcDate('2026-12-10'), toUtcDate('2026-12-15'), []), 4);
  });

  it('skips public holidays (Christmas on a Friday)', () => {
    const days = countWorkingDays(toUtcDate('2026-12-21'), toUtcDate('2026-12-25'), ['2026-12-25']);
    assert.strictEqual(days, 4);
  });

  it('returns 0 for a weekend-only range', () => {
    assert.strictEqual(countWorkingDays(toUtcDate('2026-12-12'), toUtcDate('2026-12-13'), []), 0);
  });

  it('counts a single weekday as 1', () => {
    assert.strictEqual(countWorkingDays(toUtcDate('2026-12-09'), toUtcDate('2026-12-09'), []), 1);
  });
});

describe('rangesOverlap', () => {
  const d = toUtcDate;
  it('detects partial, contained and touching overlaps', () => {
    assert.ok(rangesOverlap(d('2026-12-07'), d('2026-12-10'), d('2026-12-09'), d('2026-12-15')));
    assert.ok(rangesOverlap(d('2026-12-01'), d('2026-12-31'), d('2026-12-09'), d('2026-12-10')));
    assert.ok(rangesOverlap(d('2026-12-07'), d('2026-12-09'), d('2026-12-09'), d('2026-12-11')));
  });
  it('returns false for ranges that only sit next to each other', () => {
    assert.ok(!rangesOverlap(d('2026-12-07'), d('2026-12-08'), d('2026-12-09'), d('2026-12-11')));
  });
});

describe('monthRange', () => {
  it('returns the first and last day, including leap February', () => {
    const feb = monthRange('2028-02');
    assert.strictEqual(toIsoDate(feb.from), '2028-02-01');
    assert.strictEqual(toIsoDate(feb.to), '2028-02-29');
    assert.strictEqual(toIsoDate(monthRange('2026-12').to), '2026-12-31');
  });
});
