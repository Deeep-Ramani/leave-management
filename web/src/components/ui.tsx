import { useEffect, useState } from 'react';
import { api, ApiError, type LeaveEvent, type LeaveStatus } from '../api';

export const StatusBadge = ({ status }: { status: LeaveStatus }) => (
  <span className={`badge ${status}`}>{status}</span>
);

/** Shows the API's message, plus field errors when the API sent them. */
export const ErrorNote = ({ error }: { error: unknown }) => {
  if (!error) return null;
  const err = error instanceof ApiError ? error : null;
  return (
    <div className="error">
      {err ? err.message : 'Something went wrong'}
      {err?.errors?.length ? (
        <ul>
          {err.errors.map(e => (
            <li key={e.path + e.message}>
              <b>{e.path}</b>: {e.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export const formatRange = (start: string, end: string): string => {
  const fmt = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
};

/** The audit trail of one request: who did what, when, and why. */
export function HistoryDialog({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const [events, setEvents] = useState<LeaveEvent[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api<{ events: LeaveEvent[] }>(`/leave/requests/${requestId}/history`)
      .then(r => setEvents(r.data.events))
      .catch(setError);
  }, [requestId]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card dialog" onClick={e => e.stopPropagation()}>
        <h3>History</h3>
        <ErrorNote error={error} />
        {!events && !error && <p className="muted">Loading…</p>}
        <ol className="timeline">
          {events?.map(e => (
            <li key={e.id}>
              <b>{e.action.replace('_', ' ')}</b> by {e.actor.name}
              <div className="muted small">{new Date(e.createdAt).toLocaleString()}</div>
              {e.reason && <div className="reason">“{e.reason}”</div>}
            </li>
          ))}
        </ol>
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
