import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type LeaveType } from '../api';
import { ErrorNote } from '../components/ui';

/**
 * HR/Admin view. Shows that leave rules are data: adding a type here changes
 * behaviour without a code change. Opening a year seeds everyone's balances
 * with carry-over (safe to click twice).
 */
export function Admin() {
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({
    code: '',
    name: '',
    deductsBalance: true,
    requiresApproval: true,
    defaultAllowance: 0,
    carryOverMax: 0,
  });
  const [year, setYear] = useState(new Date().getFullYear() + 1);

  const reload = useCallback(() => {
    api<{ leaveTypes: LeaveType[] }>('/leave/types').then(
      r => setTypes(r.data.leaveTypes),
      setError,
    );
  }, []);
  useEffect(reload, [reload]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg('');
    try {
      await api('/leave/types', { method: 'POST', body: form });
      setMsg(`Leave type ${form.code.toUpperCase()} created.`);
      setForm({ ...form, code: '', name: '' });
      reload();
    } catch (err) {
      setError(err);
    }
  };

  const openYear = async () => {
    setError(null);
    setMsg('');
    try {
      const { data } = await api<{ created: number; skipped: number }>('/leave/years', {
        method: 'POST',
        body: { year },
      });
      setMsg(`${year}: ${data.created} balance(s) created, ${data.skipped} already existed.`);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <section>
      <h2>Leave settings</h2>
      <ErrorNote error={error} />
      {msg && <p className="ok">{msg}</p>}

      <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Uses balance</th>
            <th>Needs approval</th>
            <th>Days / year</th>
            <th>Max carry-over</th>
          </tr>
        </thead>
        <tbody>
          {types.map(t => (
            <tr key={t.id}>
              <td>
                <code>{t.code}</code>
              </td>
              <td>{t.name}</td>
              <td>{t.deductsBalance ? 'Yes' : 'No'}</td>
              <td>{t.requiresApproval ? 'Yes' : 'No (auto)'}</td>
              <td>{t.deductsBalance ? t.defaultAllowance : '—'}</td>
              <td>{t.deductsBalance ? t.carryOverMax : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <form className="card form" onSubmit={create}>
        <h3>Add a leave type</h3>
        <div className="grid">
          <label>
            Code
            <input
              value={form.code}
              placeholder="PARENTAL"
              onChange={e => setForm({ ...form, code: e.target.value })}
            />
          </label>
          <label>
            Name
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>
            Days / year
            <input
              type="number"
              min={0}
              value={form.defaultAllowance}
              onChange={e => setForm({ ...form, defaultAllowance: Number(e.target.value) })}
            />
          </label>
          <label>
            Max carry-over
            <input
              type="number"
              min={0}
              value={form.carryOverMax}
              onChange={e => setForm({ ...form, carryOverMax: Number(e.target.value) })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={form.deductsBalance}
              onChange={e => setForm({ ...form, deductsBalance: e.target.checked })}
            />
            Uses a balance
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={form.requiresApproval}
              onChange={e => setForm({ ...form, requiresApproval: e.target.checked })}
            />
            Needs approval
          </label>
        </div>
        <button className="primary">Create</button>
      </form>

      <div className="card form">
        <h3>Open a leave year</h3>
        <p className="muted small">
          Gives every active employee their allowance for each balance type, plus unused days from
          the year before up to the type's carry-over cap.
        </p>
        <div className="row">
          <input type="number" value={year} onChange={e => setYear(Number(e.target.value))} />
          <button className="primary" onClick={openYear}>
            Open {year}
          </button>
        </div>
      </div>
    </section>
  );
}
