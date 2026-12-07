/**
 * Working-day arithmetic for leave requests. Pure functions, no database:
 * easy to unit test and to explain.
 *
 * Assumptions (documented in README):
 *  - Leave is booked in whole days. Half days are out of scope for the POC.
 *  - Saturday and Sunday are never charged.
 *  - Company-wide public holidays (table `public_holidays`) are never charged.
 *  - All dates are calendar dates in UTC ("2026-12-24"), with no time or time zone.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-24" → Date at 00:00 UTC. */
export const toUtcDate = (isoDate: string): Date => new Date(`${isoDate}T00:00:00.000Z`);

/** Date → "2026-12-24". */
export const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);

const isWeekend = (date: Date): boolean => {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
};

/**
 * Number of chargeable days from `start` to `end`, both inclusive:
 * weekdays only, minus any date in `holidays` (ISO strings).
 */
export const countWorkingDays = (start: Date, end: Date, holidays: Iterable<string>): number => {
  const holidaySet = new Set(holidays);
  let days = 0;
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const date = new Date(t);
    if (!isWeekend(date) && !holidaySet.has(toIsoDate(date))) days += 1;
  }
  return days;
};

/** Two inclusive date ranges overlap when each starts on or before the other ends. */
export const rangesOverlap = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean =>
  aStart.getTime() <= bEnd.getTime() && bStart.getTime() <= aEnd.getTime();

/** First and last day of a "YYYY-MM" month, as UTC dates. */
export const monthRange = (month: string): { from: Date; to: Date } => {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  const from = new Date(Date.UTC(year, monthIndex - 1, 1));
  const to = new Date(Date.UTC(year, monthIndex, 0));
  return { from, to };
};
