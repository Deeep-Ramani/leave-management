import { useEffect, useMemo, useState } from 'react';
import { api, hasPermission, type CalendarEntry, type Department, type Me } from '../api';
import { ErrorNote } from '../components/ui';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Month grid: one row per person who is off, one column per day.
 * The API returns only the requests that touch this month, for one department
 * (or all, for HR), already filtered and paginated in SQL.
 */
export function TeamCalendar({ me }: { me: Me }) {
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}`);
  const [departmentId, setDepartmentId] = useState<string>('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const canSeeAll = hasPermission(me, 'calendar:all');

  useEffect(() => {
    if (!canSeeAll) return;
    api<Department[]>('/departments?limit=100').then(r => setDepartments(r.data), setError);
  }, [canSeeAll]);

  useEffect(() => {
    const dept = departmentId ? `&departmentId=${departmentId}` : '';
    api<CalendarEntry[]>(`/leave/calendar?month=${month}&limit=100${dept}`)
      .then(r => {
        setEntries(r.data);
        setTotal(Number(r.meta?.total ?? r.data.length));
        setError(null);
      })
      .catch(setError);
  }, [month, departmentId]);

  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dayList = Array.from({ length: days }, (_, i) => i + 1);

  const rows = useMemo(() => {
    const byPerson = new Map<string, { name: string; dept: string; entries: CalendarEntry[] }>();
    for (const e of entries) {
      const row = byPerson.get(e.employee.id) ?? {
        name: e.employee.name,
        dept: e.department?.name ?? '',
        entries: [],
      };
      row.entries.push(e);
      byPerson.set(e.employee.id, row);
    }
    return [...byPerson.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [entries]);

  const shift = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  };

  const cellFor = (row: { entries: CalendarEntry[] }, day: number) => {
    const iso = `${month}-${pad(day)}`;
    return row.entries.find(e => e.startDate <= iso && iso <= e.endDate);
  };

  return (
    <section>
      <div className="row between">
        <h2>Team calendar</h2>
        <div className="row">
          {canSeeAll && (
            <select value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
              <option value="">My department</option>
              <option value="all">Whole company</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <button onClick={() => shift(-1)}>‹</button>
          <input
            type="month"
            value={month}
            onChange={e => e.target.value && setMonth(e.target.value)}
          />
          <button onClick={() => shift(1)}>›</button>
        </div>
      </div>
      <ErrorNote error={error} />
      <p className="muted small">
        {total} request(s) this month. Solid = approved, striped = pending.
      </p>
      <div className="calendar-wrap">
        <table className="calendar">
          <thead>
            <tr>
              <th className="name">Person</th>
              {dayList.map(d => {
                const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
                return (
                  <th key={d} className={wd === 0 || wd === 6 ? 'weekend' : ''}>
                    {d}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={days + 1} className="muted">
                  Nobody is off this month.
                </td>
              </tr>
            )}
            {rows.map(row => (
              <tr key={row.name}>
                <td className="name">
                  {row.name}
                  {departmentId === 'all' && <div className="muted small">{row.dept}</div>}
                </td>
                {dayList.map(d => {
                  const e = cellFor(row, d);
                  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
                  const weekend = wd === 0 || wd === 6;
                  return (
                    <td
                      key={d}
                      className={[
                        weekend ? 'weekend' : '',
                        e ? `off ${e.status} t-${e.leaveType.code}` : '',
                      ]
                        .join(' ')
                        .trim()}
                      title={e ? `${e.leaveType.name} (${e.status})` : ''}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
