import { useCallback, useEffect, useState } from 'react';
import { api, type PendingApproval } from '../api';
import { ErrorNote, formatRange, HistoryDialog } from '../components/ui';

/**
 * Manager view: pending requests from direct reports only (the API scopes it),
 * oldest first, each with a warning listing teammates already off those days.
 * If another manager or tab decided a request first, the API answers 409 and we
 * show that message and refresh the queue.
 */
export function Approvals() {
  const [items, setItems] = useState<PendingApproval[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [historyId, setHistoryId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const { data } = await api<PendingApproval[]>('/leave/approvals?limit=50');
      setItems(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const decide = async (id: string, action: 'approve' | 'reject') => {
    setError(null);
    try {
      await api(`/leave/approvals/${id}/${action}`, {
        method: 'POST',
        body: action === 'reject' ? { reason } : undefined,
      });
      setRejecting(null);
      setReason('');
    } catch (err) {
      setError(err);
    }
    await reload();
  };

  return (
    <section>
      <h2>Approvals</h2>
      <p className="muted">Pending requests from your direct reports, oldest first.</p>
      <ErrorNote error={error} />
      {loaded && items.length === 0 && <p className="card muted">Nothing waiting for you.</p>}
      <div className="stack">
        {items.map(r => (
          <div className="card approval" key={r.id}>
            <div className="row between">
              <div>
                <b>{r.employee.name}</b> · {r.leaveType.name}
                <div>
                  {formatRange(r.startDate, r.endDate)} · <b>{r.days}</b> working day(s)
                </div>
                {r.note && <div className="muted">“{r.note}”</div>}
              </div>
              <div className="actions">
                <button className="link" onClick={() => setHistoryId(r.id)}>
                  History
                </button>
                <button className="primary" onClick={() => decide(r.id, 'approve')}>
                  Approve
                </button>
                <button onClick={() => setRejecting(rejecting === r.id ? null : r.id)}>
                  Reject
                </button>
              </div>
            </div>

            {r.teamOverlaps.length > 0 && (
              <div className="overlap">
                ⚠ Also off on some of these days:{' '}
                {r.teamOverlaps
                  .map(
                    o => `${o.employee.name} (${formatRange(o.startDate, o.endDate)}, ${o.status})`,
                  )
                  .join('; ')}
              </div>
            )}

            {rejecting === r.id && (
              <div className="row reject">
                <input
                  autoFocus
                  placeholder="Reason (required)"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                />
                <button className="danger" onClick={() => decide(r.id, 'reject')}>
                  Confirm reject
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {historyId && <HistoryDialog requestId={historyId} onClose={() => setHistoryId(null)} />}
    </section>
  );
}
