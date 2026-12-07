import { useState, type FormEvent } from 'react';
import { api, ApiError, setSession } from '../api';

const DEMO = [
  { label: 'Employee (Eddie)', email: 'employee@bopl.dev' },
  { label: 'Employee (Arjun)', email: 'arjun@bopl.dev' },
  { label: 'Manager (Mona)', email: 'manager@bopl.dev' },
  { label: 'HR / Admin (Ada)', email: 'admin@bopl.dev' },
];

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState('employee@bopl.dev');
  const [password, setPassword] = useState('Passw0rd!');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api<{ accessToken: string; refreshToken: string }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      onLoggedIn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>Leave management</h1>
        <p className="muted">Sign in to request leave, approve your team, or see who is off.</p>
        <label>
          Email
          <input value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="demo">
          <span className="muted">Demo accounts (password Passw0rd!):</span>
          {DEMO.map(d => (
            <button type="button" key={d.email} className="chip" onClick={() => setEmail(d.email)}>
              {d.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
