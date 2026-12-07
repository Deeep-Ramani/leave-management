import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Balance, type LeaveRequest, type LeaveType } from '../api';
import { ErrorNote, formatRange, HistoryDialog, StatusBadge } from '../components/ui';

/**
 * Employee view: balances for a year, a form to request leave, and my requests
 * (with cancel and history). Every number shown comes from the API; the browser
 * never calculates days or balances itself.
 */
export function MyLeave() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      const [b, r] = await Promise.all([
        api<{ balances: Balance[] }>(`/leave/balances?year=${year}`),
        api<LeaveRequest[]>(`/leave/requests?year=${year}&limit=50`),
      ]);
      setBalances(b.data.balances);
      setRequests(r.data);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [year]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    api<{ leaveTypes: LeaveType[] }>('/leave/types').then(
      r => setTypes(r.data.leaveTypes),
      setError,
    );
  }, []);

  const cancel = async (id: string) => {
    try {
      await api(`/leave/requests/${id}/cancel`, { method: 'POST' });
      await reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <section>
      <div className="row between">
        <h2>My leave</h2>
        <select value={year} onChange={e => setYear(Number(e.target.value))}>
          {[thisYear - 1, thisYear, thisYear + 1].map(y => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </div>

      <div className="balances">
        {balances.length === 0 && <p className="muted">No balances opened for {year} yet.</p>}
        {balances.map(b => (
          <div className="card balance" key={b.leaveType.id}>
            <div className="muted small">{b.leaveType.name}</div>
            <div className="big">{b.remaining}</div>
            <div className="small">
              days left · {b.allocated} allowance
              {b.carriedOver > 0 && ` + ${b.carriedOver} carried over`} · {b.used} used
              {b.pending > 0 && <span className="warn"> · {b.pending} pending</span>}
            </div>
          </div>
        ))}
      </div>

      <RequestForm types={types} onSubmitted={reload} />

      <ErrorNote error={error} />

      <h3>My requests in {year}</h3>
      <table>
        <thead>
          <tr>
            <th>Dates</th>
            <th>Type</th>
            <th>Days</th>
            <th>Status</th>
            <th>Decision</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {requests.length === 0 && (
            <tr>
              <td colSpan={6} className="muted">
                No requests yet.
              </td>
            </tr>
          )}
          {requests.map(r => (
            <tr key={r.id}>
              <td>{formatRange(r.startDate, r.endDate)}</td>
              <td>{r.leaveType.name}</td>
              <td>{r.days}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td className="small">
                {r.decidedBy ? `${r.decidedBy.name}` : '—'}
                {r.decisionReason && <div className="muted">“{r.decisionReason}”</div>}
              </td>
              <td>
                <div className="actions">
                  <button className="link" onClick={() => setHistoryId(r.id)}>
                    History
                  </button>
                  {(r.status === 'pending' || r.status === 'approved') && (
                    <button className="link danger" onClick={() => cancel(r.id)}>
                      Cancel
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {historyId && <HistoryDialog requestId={historyId} onClose={() => setHistoryId(null)} />}
    </section>
  );
}

function RequestForm({ types, onSubmitted }: { types: LeaveType[]; onSubmitted: () => void }) {
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const typeId = leaveTypeId || types[0]?.id || '';
  const chosen = types.find(t => t.id === typeId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone('');
    try {
      const { data } = await api<{ request: LeaveRequest }>('/leave/requests', {
        method: 'POST',
        body: { leaveTypeId: typeId, startDate, endDate: endDate || startDate, note },
      });
      setDone(
        `${data.request.days} working day(s) requested — ${
          data.request.status === 'approved' ? 'approved automatically' : 'waiting for your manager'
        }.`,
      );
      setStartDate('');
      setEndDate('');
      setNote('');
      onSubmitted();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Request leave</h3>
      <div className="grid">
        <label>
          Type
          <select value={typeId} onChange={e => setLeaveTypeId(e.target.value)}>
            {types.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            required
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={e => setEndDate(e.target.value)}
          />
        </label>
        <label className="wide">
          Note (optional)
          <input value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
        </label>
      </div>
      {chosen && (
        <p className="muted small">
          {chosen.requiresApproval ? 'Needs manager approval.' : 'Approved automatically.'}{' '}
          {chosen.deductsBalance ? 'Uses your balance.' : 'Does not use a balance.'} Weekends and
          public holidays are not counted.
        </p>
      )}
      <ErrorNote error={error} />
      {done && <p className="ok">{done}</p>}
      <button className="primary" disabled={busy || !startDate}>
        {busy ? 'Sending…' : 'Submit request'}
      </button>
    </form>
  );
}
