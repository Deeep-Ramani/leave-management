/**
 * Minimal 5-field cron matcher (minute hour day-of-month month day-of-week), evaluated in UTC.
 * Each field is `*`, a number, a list (`1,15`), or a step (`*\/5`). Ranges and names are not supported.
 * Used by the in-process scheduler only; BullMQ parses full cron expressions itself.
 */

const fieldMatches = (field: string, value: number): boolean =>
  field.split(',').some(part => {
    if (part === '*') return true;
    const step = /^\*\/(\d+)$/.exec(part);
    if (step) return value % Number(step[1]) === 0;
    return /^\d+$/.test(part) && Number(part) === value;
  });

export const isValidCron = (pattern: string): boolean =>
  pattern.trim().split(/\s+/).length === 5 &&
  pattern
    .trim()
    .split(/\s+/)
    .every(field => field.split(',').every(part => /^(\*|\d+|\*\/[1-9]\d*)$/.test(part)));

export const matchesCron = (pattern: string, date: Date): boolean => {
  if (!isValidCron(pattern)) throw new Error(`Unsupported cron pattern "${pattern}"`);
  const [minute, hour, dayOfMonth, month, dayOfWeek] = pattern.trim().split(/\s+/) as [
    string,
    string,
    string,
    string,
    string,
  ];
  return (
    fieldMatches(minute, date.getUTCMinutes()) &&
    fieldMatches(hour, date.getUTCHours()) &&
    fieldMatches(dayOfMonth, date.getUTCDate()) &&
    fieldMatches(month, date.getUTCMonth() + 1) &&
    fieldMatches(dayOfWeek, date.getUTCDay())
  );
};
