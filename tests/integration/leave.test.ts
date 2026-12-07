import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { seedLeaveTypes } from '../../src/modules/leave/leave.seeder.js';
import { openYear } from '../../src/modules/leave/leave.service.js';
import { toUtcDate } from '../../src/modules/leave/leave-days.js';
import { tokenFor } from '../helpers/auth.js';

/*
 * End-to-end tests over HTTP against a real Postgres (leave_test).
 * 2027-01-04 is a Monday; every date below is in 2027, so nothing has "started".
 */

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const YEAR = 2027;

interface Person {
  token: string;
  userId: string;
}

interface Org {
  types: Record<string, string>;
  eng: string;
  prd: string;
  mona: Person; // ENG manager
  paul: Person; // PRD manager, NOT Eddie's manager
  eddie: Person; // ENG, reports to Mona
  priya: Person; // ENG, reports to Mona
  nina: Person; // PRD, reports to Paul
  admin: Person;
}

/** A small org: two departments, two managers, three reports, one HR admin. */
const buildOrg = async (): Promise<Org> => {
  const types = await seedLeaveTypes();
  const [eng, prd] = await Promise.all([
    prisma.department.create({ data: { name: 'Engineering', code: 'ENG' } }),
    prisma.department.create({ data: { name: 'Product', code: 'PRD' } }),
  ]);
  const mona = await tokenFor('manager', { name: 'Mona' });
  const paul = await tokenFor('manager', { name: 'Paul' });
  const eddie = await tokenFor('employee', { name: 'Eddie' });
  const priya = await tokenFor('employee', { name: 'Priya' });
  const nina = await tokenFor('employee', { name: 'Nina' });
  const admin = await tokenFor('admin', { name: 'Ada' });

  const place = (p: Person, departmentId: string, managerId: string | null) =>
    prisma.user.update({ where: { id: p.userId }, data: { departmentId, managerId } });
  await Promise.all([
    place(mona, eng.id, null),
    place(paul, prd.id, null),
    place(eddie, eng.id, mona.userId),
    place(priya, eng.id, mona.userId),
    place(nina, prd.id, paul.userId),
    place(admin, eng.id, null),
  ]);
  await openYear(YEAR);
  return { types, eng: eng.id, prd: prd.id, mona, paul, eddie, priya, nina, admin };
};

const submit = (p: Person, body: Record<string, unknown>) =>
  request(app).post('/api/v1/leave/requests').set(auth(p.token)).send(body);

const balanceOf = async (p: Person, code: string) => {
  const res = await request(app).get(`/api/v1/leave/balances?year=${YEAR}`).set(auth(p.token));
  return res.body.data.balances.find(
    (b: { leaveType: { code: string } }) => b.leaveType.code === code,
  );
};

let org: Org;

describe('Leave API', () => {
  beforeEach(async () => {
    org = await buildOrg();
  });

  describe('access', () => {
    it('rejects anonymous calls on every leave endpoint', async () => {
      for (const path of [
        '/types',
        '/balances',
        '/requests',
        '/approvals',
        '/calendar?month=2027-01',
      ]) {
        const res = await request(app).get(`/api/v1/leave${path}`);
        assert.strictEqual(res.status, 401, path);
      }
    });

    it('only HR/Admin can create leave types; the new type is pure data', async () => {
      const body = { code: 'parental', name: 'Parental leave', defaultAllowance: 30 };
      const denied = await request(app)
        .post('/api/v1/leave/types')
        .set(auth(org.eddie.token))
        .send(body);
      assert.strictEqual(denied.status, 403);

      const created = await request(app)
        .post('/api/v1/leave/types')
        .set(auth(org.admin.token))
        .send(body);
      assert.strictEqual(created.status, 201);
      assert.strictEqual(created.body.data.leaveType.code, 'PARENTAL');
    });
  });

  describe('submit', () => {
    it('validates input with field-level errors', async () => {
      const res = await submit(org.eddie, {
        leaveTypeId: 'nope',
        startDate: '2027-02-30',
        endDate: '2027-01-01',
      });
      assert.strictEqual(res.status, 400);
      const paths = res.body.errors.map((e: { path: string }) => e.path);
      assert.ok(paths.includes('leaveTypeId'));
      assert.ok(paths.includes('startDate'));
    });

    it('counts weekdays only and skips public holidays', async () => {
      await prisma.publicHoliday.create({
        data: { date: toUtcDate('2027-01-06'), name: 'Test day' },
      });
      // Mon 4 → Sun 10 = 5 weekdays, minus the Wednesday holiday = 4.
      const res = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-10',
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.data.request.days, 4);
      assert.strictEqual(res.body.data.request.status, 'pending');
    });

    it('rejects weekend-only, cross-year, overlapping and over-balance requests', async () => {
      const weekend = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-09',
        endDate: '2027-01-10',
      });
      assert.strictEqual(weekend.body.code, 'NO_WORKING_DAYS');

      const crossYear = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-12-30',
        endDate: '2028-01-04',
      });
      assert.strictEqual(crossYear.body.code, 'LEAVE_SPANS_YEARS');

      await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-03-01',
        endDate: '2027-03-05',
      });
      const overlap = await submit(org.eddie, {
        leaveTypeId: org.types.UNPAID,
        startDate: '2027-03-05',
        endDate: '2027-03-08',
      });
      assert.strictEqual(overlap.status, 409);
      assert.strictEqual(overlap.body.code, 'LEAVE_OVERLAPS_EXISTING');

      // 20 allowed, 5 already pending → 16 more is too many.
      const tooMuch = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-04-05',
        endDate: '2027-04-26',
      });
      assert.strictEqual(tooMuch.status, 409);
      assert.strictEqual(tooMuch.body.code, 'INSUFFICIENT_LEAVE_BALANCE');
    });

    it('applies each type rule from data: SICK auto-approves, UNPAID leaves the balance alone', async () => {
      const sick = await submit(org.eddie, {
        leaveTypeId: org.types.SICK,
        startDate: '2027-01-04',
        endDate: '2027-01-05',
      });
      assert.strictEqual(sick.body.data.request.status, 'approved');
      assert.strictEqual((await balanceOf(org.eddie, 'SICK')).used, 2);

      const unpaid = await submit(org.eddie, {
        leaveTypeId: org.types.UNPAID,
        startDate: '2027-05-03',
        endDate: '2027-05-07',
      });
      assert.strictEqual(unpaid.body.data.request.status, 'pending');
      await request(app)
        .post(`/api/v1/leave/approvals/${unpaid.body.data.request.id}/approve`)
        .set(auth(org.mona.token));
      assert.strictEqual(await balanceOf(org.eddie, 'UNPAID'), undefined);
      assert.strictEqual((await balanceOf(org.eddie, 'ANNUAL')).used, 0);
    });
  });

  describe('approval', () => {
    it('approve charges the balance once and writes the audit trail', async () => {
      const sub = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-08',
        note: 'Trip',
      });
      const id = sub.body.data.request.id;

      const queue = await request(app).get('/api/v1/leave/approvals').set(auth(org.mona.token));
      assert.deepStrictEqual(
        queue.body.data.map((r: { id: string }) => r.id),
        [id],
      );

      const ok = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.mona.token));
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(ok.body.data.request.decidedBy.id, org.mona.userId);

      const again = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.mona.token));
      assert.strictEqual(again.status, 409);

      const balance = await balanceOf(org.eddie, 'ANNUAL');
      assert.strictEqual(balance.used, 5);
      assert.strictEqual(balance.remaining, 15);

      const history = await request(app)
        .get(`/api/v1/leave/requests/${id}/history`)
        .set(auth(org.eddie.token));
      assert.deepStrictEqual(
        history.body.data.events.map((e: { action: string }) => e.action),
        ['submitted', 'approved'],
      );
    });

    it('a manager only sees and decides their direct reports (404 otherwise); admin cannot approve', async () => {
      const sub = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-05',
      });
      const id = sub.body.data.request.id;

      const paulQueue = await request(app).get('/api/v1/leave/approvals').set(auth(org.paul.token));
      assert.strictEqual(paulQueue.body.data.length, 0);

      const paulApprove = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.paul.token));
      assert.strictEqual(paulApprove.status, 404);

      const paulHistory = await request(app)
        .get(`/api/v1/leave/requests/${id}/history`)
        .set(auth(org.paul.token));
      assert.strictEqual(paulHistory.status, 404);

      const adminApprove = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.admin.token));
      assert.strictEqual(adminApprove.status, 403);

      const employeeApprove = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.priya.token));
      assert.strictEqual(employeeApprove.status, 403);

      const stillPending = await prisma.leaveRequest.findUniqueOrThrow({ where: { id } });
      assert.strictEqual(stillPending.status, 'pending');
    });

    it('a manager cannot approve their own request; their own manager can', async () => {
      await prisma.user.update({
        where: { id: org.mona.userId },
        data: { managerId: org.paul.userId },
      });
      const sub = await submit(org.mona, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-05',
      });
      const id = sub.body.data.request.id;

      const own = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.mona.token));
      assert.strictEqual(own.status, 404);

      const boss = await request(app)
        .post(`/api/v1/leave/approvals/${id}/approve`)
        .set(auth(org.paul.token));
      assert.strictEqual(boss.status, 200);
    });

    it('reject needs a reason and records it', async () => {
      const sub = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-05',
      });
      const id = sub.body.data.request.id;
      const url = `/api/v1/leave/approvals/${id}/reject`;

      const noReason = await request(app).post(url).set(auth(org.mona.token)).send({});
      assert.strictEqual(noReason.status, 400);

      const ok = await request(app)
        .post(url)
        .set(auth(org.mona.token))
        .send({ reason: 'Release week' });
      assert.strictEqual(ok.body.data.request.status, 'rejected');
      assert.strictEqual(ok.body.data.request.decisionReason, 'Release week');
      assert.strictEqual((await balanceOf(org.eddie, 'ANNUAL')).used, 0);
    });

    it('shows teammates who are off on the same days', async () => {
      await submit(org.priya, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-06',
        endDate: '2027-01-08',
      });
      await submit(org.nina, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-06',
        endDate: '2027-01-08',
      });
      await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-06',
      });

      const queue = await request(app).get('/api/v1/leave/approvals').set(auth(org.mona.token));
      const eddieItem = queue.body.data.find(
        (r: { employee: { id: string } }) => r.employee.id === org.eddie.userId,
      );
      // Priya (same department) overlaps; Nina is in Product, so she is not listed.
      assert.deepStrictEqual(
        eddieItem.teamOverlaps.map((o: { employee: { id: string } }) => o.employee.id),
        [org.priya.userId],
      );
    });
  });

  describe('concurrency', () => {
    it('two simultaneous approvals of the same request: exactly one wins, balance charged once', async () => {
      const sub = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-08',
      });
      const id = sub.body.data.request.id;
      const url = `/api/v1/leave/approvals/${id}/approve`;

      const results = await Promise.all(
        Array.from({ length: 5 }, () => request(app).post(url).set(auth(org.mona.token))),
      );
      const statuses = results.map(r => r.status).sort();
      assert.deepStrictEqual(statuses, [200, 409, 409, 409, 409]);
      assert.strictEqual((await balanceOf(org.eddie, 'ANNUAL')).used, 5);

      const approvals = await prisma.leaveRequestEvent.count({
        where: { requestId: id, action: 'approved' },
      });
      assert.strictEqual(approvals, 1);
    });

    it('two different requests that together exceed the balance: only one can be approved', async () => {
      // Created directly so both are pending at once (submit would refuse the second).
      const make = () =>
        prisma.leaveRequest.create({
          data: {
            employeeId: org.eddie.userId,
            leaveTypeId: org.types.ANNUAL!,
            startDate: toUtcDate('2027-06-01'),
            endDate: toUtcDate('2027-06-21'),
            days: 15,
          },
        });
      const [a, b] = await Promise.all([make(), make()]);

      const results = await Promise.all(
        [a, b].map(r =>
          request(app).post(`/api/v1/leave/approvals/${r.id}/approve`).set(auth(org.mona.token)),
        ),
      );
      assert.deepStrictEqual(results.map(r => r.status).sort(), [200, 409]);
      const loser = results.find(r => r.status === 409)!;
      assert.strictEqual(loser.body.code, 'INSUFFICIENT_LEAVE_BALANCE');

      const balance = await balanceOf(org.eddie, 'ANNUAL');
      assert.strictEqual(balance.used, 15);
      // The loser's status change was rolled back with its balance update.
      const statuses = await prisma.leaveRequest.findMany({ where: { id: { in: [a.id, b.id] } } });
      assert.deepStrictEqual(statuses.map(s => s.status).sort(), ['approved', 'pending']);
    });
  });

  describe('after approval', () => {
    it('approved rows are locked in the database; cancel gives the balance back', async () => {
      const sub = await submit(org.eddie, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-04',
        endDate: '2027-01-08',
      });
      const id = sub.body.data.request.id;
      await request(app).post(`/api/v1/leave/approvals/${id}/approve`).set(auth(org.mona.token));

      // Even a direct DB edit cannot move the dates of approved leave.
      await assert.rejects(
        prisma.leaveRequest.update({ where: { id }, data: { endDate: toUtcDate('2027-01-15') } }),
      );

      const cancelled = await request(app)
        .post(`/api/v1/leave/requests/${id}/cancel`)
        .set(auth(org.eddie.token));
      assert.strictEqual(cancelled.status, 200);
      assert.strictEqual(cancelled.body.data.request.status, 'cancelled');
      assert.strictEqual((await balanceOf(org.eddie, 'ANNUAL')).used, 0);

      const notMine = await request(app)
        .post(`/api/v1/leave/requests/${id}/cancel`)
        .set(auth(org.priya.token));
      assert.strictEqual(notMine.status, 404);
    });

    it('the database refuses a balance that would go below zero', async () => {
      await assert.rejects(
        prisma.leaveBalance.updateMany({
          where: { employeeId: org.eddie.userId, year: YEAR },
          data: { used: 99 },
        }),
      );
    });
  });

  describe('calendar', () => {
    it('shows my department for the month; other departments need calendar:all', async () => {
      await submit(org.priya, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-06',
        endDate: '2027-01-08',
      });
      await submit(org.nina, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-01-06',
        endDate: '2027-01-08',
      });
      await submit(org.priya, {
        leaveTypeId: org.types.ANNUAL,
        startDate: '2027-03-01',
        endDate: '2027-03-02',
      });

      const mine = await request(app)
        .get('/api/v1/leave/calendar?month=2027-01')
        .set(auth(org.eddie.token));
      assert.strictEqual(mine.status, 200);
      assert.deepStrictEqual(
        mine.body.data.map((e: { employee: { id: string } }) => e.employee.id),
        [org.priya.userId],
      );
      assert.strictEqual(mine.body.meta.total, 1);

      const other = await request(app)
        .get(`/api/v1/leave/calendar?month=2027-01&departmentId=${org.prd}`)
        .set(auth(org.eddie.token));
      assert.strictEqual(other.status, 403);

      const all = await request(app)
        .get('/api/v1/leave/calendar?month=2027-01&departmentId=all')
        .set(auth(org.admin.token));
      assert.strictEqual(all.body.meta.total, 2);
    });
  });

  describe('opening a year', () => {
    it('carries over unused days up to the cap, and is safe to run twice', async () => {
      // Eddie used 3 of 20 ANNUAL → 17 left, cap is 5. SICK has no carry-over.
      await prisma.leaveBalance.updateMany({
        where: { employeeId: org.eddie.userId, year: YEAR, leaveTypeId: org.types.ANNUAL },
        data: { used: 3 },
      });

      const first = await request(app)
        .post('/api/v1/leave/years')
        .set(auth(org.admin.token))
        .send({ year: YEAR + 1 });
      assert.strictEqual(first.status, 201);
      assert.ok(first.body.data.created > 0);

      const second = await request(app)
        .post('/api/v1/leave/years')
        .set(auth(org.admin.token))
        .send({ year: YEAR + 1 });
      assert.strictEqual(second.body.data.created, 0);

      const next = await prisma.leaveBalance.findMany({
        where: { employeeId: org.eddie.userId, year: YEAR + 1 },
        include: { leaveType: true },
      });
      const byCode = Object.fromEntries(next.map(b => [b.leaveType.code, b]));
      assert.strictEqual(byCode.ANNUAL!.carriedOver, 5);
      assert.strictEqual(byCode.ANNUAL!.allocated, 20);
      assert.strictEqual(byCode.SICK!.carriedOver, 0);

      const denied = await request(app)
        .post('/api/v1/leave/years')
        .set(auth(org.mona.token))
        .send({ year: YEAR + 2 });
      assert.strictEqual(denied.status, 403);
    });
  });
});
