# Leave and Absence Management — POC

Full-stack proof of concept for the **React to Full-Stack 101** goal: an Express + PostgreSQL API
built on the department's `express-modular-monolith-starter`, and a React app on top of it.

Employees request leave, managers approve or reject it for their direct reports, and everyone
sees who is off in their team. HR/Admin configures the leave rules. The parts the brief cares
about most — **balances that can't go negative, approvals that are safe when two people click at
once, and a calendar that scales** — are enforced in the database, not only in code.

```
web/  (React + Vite)  ──/api──▶  src/  (Express 5 + Zod + Prisma 7)  ──▶  PostgreSQL
```

---

## Run it

### Everything in Docker

```bash
cp .env.example .env          # defaults work for local use
docker compose up --build     # postgres → migrate → seed → api → web
```

Open **http://localhost:8080**. API docs (Swagger): http://localhost:5200/docs

### Local development (hot reload)

```bash
pnpm install && cp .env.example .env
docker compose up -d postgres          # or point DATABASE_URL at your own Postgres
pnpm prisma:migrate:deploy && pnpm seed
pnpm dev                               # API on :5200

cd web && pnpm install && pnpm dev     # React on :5173 (proxies /api to :5200)
```

### Demo accounts (password `Passw0rd!`)

| Account             | Role       | What to try                                                                       |
| ------------------- | ---------- | --------------------------------------------------------------------------------- |
| `employee@bopl.dev` | Employee   | Balances, request leave, cancel, history                                          |
| `arjun@bopl.dev`    | Employee   | Has a pending request that overlaps Priya's approved leave                        |
| `manager@bopl.dev`  | Manager    | Approval queue for Eddie, Priya, Arjun (with overlap warnings); team calendar     |
| `director@bopl.dev` | Manager    | Approves Mona's and Paul's leave (managers have managers too)                     |
| `admin@bopl.dev`    | HR / Admin | Leave settings: add a leave type, open a year; calendar for any department or all |

Reporting line in the seed: Diana → Mona (ENG) → Eddie, Priya, Arjun; Diana → Paul (PRD) → Nina.

---

## What it does

| Area             | Behaviour                                                                                                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leave types      | `ANNUAL` (balance, approval, 20 days, carry over ≤ 5), `SICK` (balance, **auto-approved**, 10 days), `UNPAID` (no balance, approval). New types are rows, not code.                       |
| Balances         | Per employee, type and year: `allocated`, `carriedOver`, `used`. `remaining = allocated + carriedOver − used`. Pending days shown separately.                                             |
| Submit           | Working days only (weekends and `public_holidays` excluded); one calendar year per request; no overlap with your own pending/approved leave; enough balance after what's already pending. |
| Approve / reject | Manager decides **direct reports only**. Reject needs a reason. Admin can't approve; nobody can approve their own request.                                                                |
| After approval   | Dates, days, type and employee are **locked by a DB trigger**. To change approved leave: cancel (balance returned) and resubmit. Started leave can't be cancelled.                        |
| Team overlap     | Each item in the manager's queue lists teammates (same department) off on any of the same days — a real query.                                                                            |
| Calendar         | Month view of who is off in your department; HR can pick any department or the whole company. Filtered and paginated in SQL.                                                              |
| Audit trail      | Every submit / approve / auto-approve / reject / cancel writes a row with actor, from → to status, reason and time.                                                                       |
| Year opening     | `POST /leave/years` gives everyone their allowance plus capped carry-over from last year. Idempotent.                                                                                     |

### API (all under `/api/v1/leave`, all need a Bearer token)

| Method | Path                                    | Who                                        |
| ------ | --------------------------------------- | ------------------------------------------ |
| GET    | `/types`                                | anyone signed in                           |
| POST   | `/types`                                | `leave-types:write` (HR)                   |
| GET    | `/balances?year=`                       | self                                       |
| POST   | `/years`                                | `leave-balances:write`                     |
| POST   | `/requests`                             | self                                       |
| GET    | `/requests?status=&year=`               | self                                       |
| POST   | `/requests/:id/cancel`                  | owner                                      |
| GET    | `/requests/:id/history`                 | owner, their manager, HR                   |
| GET    | `/approvals`                            | `leave:approve`                            |
| POST   | `/approvals/:id/approve`                | `leave:approve` + manager of the employee  |
| POST   | `/approvals/:id/reject`                 | same, body `{ reason }`                    |
| GET    | `/calendar?month=YYYY-MM&departmentId=` | own dept; other/`all` needs `calendar:all` |

Errors use the starter's envelope: `{ success: false, statusCode, code, message, errors? }`, with
codes such as `INSUFFICIENT_LEAVE_BALANCE`, `LEAVE_REQUEST_NOT_PENDING`, `LEAVE_OVERLAPS_EXISTING`.

---

## Design decisions (the questions in the brief)

**Where is the balance stored, and what if someone edits the database directly?**
As a stored running total in `leave_balances` (`used` is incremented on approve and decremented
on cancel), not recomputed from requests on every read. A `CHECK` constraint
(`used >= 0 AND used <= allocated + carried_over`) means even a manual SQL edit cannot make a
balance negative or overdrawn. Every change to `used` happens next to an audit row, so a direct
edit is visible as a mismatch between balance and history.

**How is a double approval prevented?**
Approve is one transaction with two conditional updates:

```sql
UPDATE leave_requests SET status = 'approved' ... WHERE id = $1 AND status = 'pending';
UPDATE leave_balances  SET used = used + $days
 WHERE (employee, type, year) AND allocated + carried_over - used >= $days;
```

Postgres row locks make a second concurrent transaction wait, then re-check its `WHERE` against
the committed row: the status is no longer `pending` (0 rows → 409), or the balance no longer
covers it (0 rows → 409 and the whole transaction rolls back). There is no "read, check in
JavaScript, then write" step to race. Tests fire 5 approvals at once and two over-budget
requests at once to prove it.

**Can approved leave be edited?**
No. A `BEFORE UPDATE` trigger rejects changes to dates, days, type or employee once a row is
`approved`. Change = cancel + new request, so balance and history stay consistent.

**Where do leave rules live?**
In the `leave_types` table (`deductsBalance`, `requiresApproval`, `defaultAllowance`,
`carryOverMax`). The service branches on those flags; there is no `if (code === 'SICK')`.

**Who is "my team"?**
For approvals: direct reports (`users.manager_id`). For the calendar and overlap warnings: your
department. A manager asking for a request outside their reports gets **404, not 403**, so the
API never confirms that an id exists elsewhere.

**Does the calendar scale?**
The month, department and status filters run in SQL on an index over
`(status, start_date, end_date)`, results are paginated, and the browser never filters a full
list.

### Assumptions and limits

- Whole days only (no half days); dates are calendar dates in UTC.
- Weekends are Saturday and Sunday for everyone; holidays are company-wide.
- A request stays inside one calendar year (split year-end leave into two).
- The balance check at submit is a soft check; the hard guarantee is at approve.
- Not built (stretch goals in the brief): two-step approval, an HR audit screen, a 5,000-user
  load test.

---

## Code map

```
src/modules/leave/
  leave-days.ts         pure working-day / overlap / month maths (unit tested)
  leave.validation.ts   Zod schemas: input rules + OpenAPI response shapes
  leave.service.ts      all business rules and Prisma access (approve = the race-safe part)
  leave.controller.ts   HTTP in → one service call → sendResponse
  leave.routes.ts       authenticate → requirePermission → validate → controller, + Swagger
  leave.seeder.ts       leave types, holidays, opened years, demo requests
prisma/migrations/20261208090000_init/migration.sql   tables, indexes, CHECKs, lock trigger
web/src/
  api.ts                fetch wrapper: token, refresh on expiry, error envelope → ApiError
  App.tsx               login state and role-based tabs
  pages/                MyLeave, Approvals, TeamCalendar, Admin
```

## Tests

```bash
pnpm test:migrate   # once, against DATABASE_URL in .env.test
pnpm test           # node:test + supertest, real Postgres
```

`tests/integration/leave.test.ts` covers: no anonymous access, validation errors, working-day
counting with holidays, overlap / cross-year / balance checks, per-type rules, approve + audit,
**manager scoping (404 for someone else's report, 403 for admin)**, reject reason, team
overlaps, **concurrent approvals**, the approved-row lock, the balance CHECK, the calendar's
department scoping and month filter, and year opening with carry-over.

The original starter documentation is in [`docs/STARTER.md`](docs/STARTER.md).
