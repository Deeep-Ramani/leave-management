import { prisma } from '../../config/database.js';
import { requireId } from '../../database/seeders/seed-utils.js';
import { toUtcDate } from './leave-days.js';
import * as leaveService from './leave.service.js';

/**
 * Three leave types, each with a different combination of rules, to show that
 * the rules are data:
 *   ANNUAL  uses a balance, needs approval, 20 days a year, carry over up to 5
 *   SICK    uses a balance, approved automatically, 10 days, no carry-over
 *   UNPAID  no balance, needs approval
 */
export const LEAVE_TYPES = [
  {
    code: 'ANNUAL',
    name: 'Annual leave',
    deductsBalance: true,
    requiresApproval: true,
    defaultAllowance: 20,
    carryOverMax: 5,
  },
  {
    code: 'SICK',
    name: 'Sick leave',
    deductsBalance: true,
    requiresApproval: false,
    defaultAllowance: 10,
    carryOverMax: 0,
  },
  {
    code: 'UNPAID',
    name: 'Unpaid leave',
    deductsBalance: false,
    requiresApproval: true,
    defaultAllowance: 0,
    carryOverMax: 0,
  },
] as const;

const HOLIDAYS = [
  { date: '2026-10-02', name: 'Gandhi Jayanti' },
  { date: '2026-12-25', name: 'Christmas Day' },
  { date: '2027-01-01', name: "New Year's Day" },
  { date: '2027-01-26', name: 'Republic Day' },
  { date: '2027-08-16', name: 'Independence Day (observed)' },
];

/** Idempotent. Returns { leaveTypeCode: leaveTypeId }. */
export const seedLeaveTypes = async (): Promise<Record<string, string>> => {
  const ids: Record<string, string> = {};
  for (const type of LEAVE_TYPES) {
    const row = await prisma.leaveType.upsert({
      where: { code: type.code },
      update: { ...type, isActive: true },
      create: type,
    });
    ids[type.code] = row.id;
  }
  return ids;
};

export const seedHolidays = async (): Promise<void> => {
  for (const h of HOLIDAYS) {
    await prisma.publicHoliday.upsert({
      where: { date: toUtcDate(h.date) },
      update: { name: h.name },
      create: { date: toUtcDate(h.date), name: h.name },
    });
  }
};

/**
 * Opens this year and next, then adds a few requests so the calendar, the
 * approval queue and team-overlap warnings have something to show.
 * Demo requests are only added to an empty table, so re-seeding never duplicates.
 */
export const seedLeaveDemo = async (
  userIds: Record<string, string>,
  typeIds: Record<string, string>,
): Promise<void> => {
  const year = new Date().getUTCFullYear();
  await leaveService.openYear(year);
  await leaveService.openYear(year + 1);

  if ((await prisma.leaveRequest.count()) > 0) return;

  const annual = requireId(typeIds, 'ANNUAL');
  const priya = requireId(userIds, 'priya@bopl.dev');
  const arjun = requireId(userIds, 'arjun@bopl.dev');
  const eddie = requireId(userIds, 'employee@bopl.dev');
  const mona = requireId(userIds, 'manager@bopl.dev');

  // Priya: approved, so it shows on the calendar.
  const p = await leaveService.submitRequest(priya, {
    leaveTypeId: annual,
    startDate: `${year + 1}-01-11`,
    endDate: `${year + 1}-01-15`,
    note: 'Family trip',
  });
  await leaveService.approveRequest(mona, p.id);

  // Arjun: pending, overlaps Priya → Mona sees a team-overlap warning.
  await leaveService.submitRequest(arjun, {
    leaveTypeId: annual,
    startDate: `${year + 1}-01-13`,
    endDate: `${year + 1}-01-19`,
    note: 'Wedding',
  });

  // Eddie: a plain pending request.
  await leaveService.submitRequest(eddie, {
    leaveTypeId: annual,
    startDate: `${year + 1}-02-01`,
    endDate: `${year + 1}-02-03`,
    note: '',
  });
};
