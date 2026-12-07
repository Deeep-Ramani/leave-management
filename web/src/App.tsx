import { useCallback, useEffect, useState } from 'react';
import { api, hasPermission, loadSession, onLogout, setSession, type Me } from './api';
import { Login } from './pages/Login';
import { MyLeave } from './pages/MyLeave';
import { Approvals } from './pages/Approvals';
import { TeamCalendar } from './pages/TeamCalendar';
import { Admin } from './pages/Admin';

type Tab = 'mine' | 'approvals' | 'calendar' | 'admin';

/**
 * Shell: who is logged in, and which tabs they get. The tabs mirror the API's
 * permissions (the API enforces them anyway; hiding is only for a clean UI):
 *   leave:approve      → Approvals (managers)
 *   leave-types:write  → Admin     (HR/Admin)
 */
export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!!loadSession());
  const [tab, setTab] = useState<Tab>('mine');

  const loadMe = useCallback(async () => {
    try {
      const { data } = await api<{ user: Me }>('/auth/me');
      setMe(data.user);
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    onLogout(() => setMe(null));
    if (loadSession()) void loadMe();
  }, [loadMe]);

  const logout = async () => {
    const session = loadSession();
    if (session) {
      await api('/auth/logout', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      }).catch(() => undefined);
    }
    setSession(null);
    setMe(null);
    setTab('mine');
  };

  if (loading) return <div className="center muted">Loading…</div>;
  if (!me) return <Login onLoggedIn={loadMe} />;

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'mine', label: 'My leave', show: true },
    { id: 'approvals', label: 'Approvals', show: hasPermission(me, 'leave:approve') },
    { id: 'calendar', label: 'Team calendar', show: true },
    { id: 'admin', label: 'Leave settings', show: hasPermission(me, 'leave-types:write') },
  ];

  return (
    <div className="app">
      <header className="topbar">
        <strong className="brand">Leave</strong>
        <nav>
          {tabs
            .filter(t => t.show)
            .map(t => (
              <button
                key={t.id}
                className={tab === t.id ? 'tab active' : 'tab'}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
        </nav>
        <div className="who">
          <span>
            {me.name} <span className="muted">· {me.role.name}</span>
          </span>
          <button className="link" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <main>
        {tab === 'mine' && <MyLeave />}
        {tab === 'approvals' && <Approvals />}
        {tab === 'calendar' && <TeamCalendar me={me} />}
        {tab === 'admin' && <Admin />}
      </main>
    </div>
  );
}
