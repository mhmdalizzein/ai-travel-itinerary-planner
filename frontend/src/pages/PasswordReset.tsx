import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError, request, type Session } from '../api';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';

async function csrf() {
  return (await request<Session>('/session')).csrf_token;
}

/** Ask for a reset link. The reply is the same whether or not the account exists. */
export function ForgotPassword() {
  const { user, passwordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  if (user) return <Navigate to="/account" replace />;
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const reply = await request<{ message: string }>('/auth/forgot', {
        body: { email },
        token: await csrf(),
      });
      setSent(reply.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The link could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="auth-page single">
      <div className="auth-card">
        <h1>Reset your password</h1>
        {!passwordReset ? (
          <p>
            Password reset by email isn’t available on this site yet. Sign in with Google if your
            account uses the same email.
          </p>
        ) : sent ? (
          <p role="status">{sent}</p>
        ) : (
          <form noValidate onSubmit={send} aria-busy={busy}>
            <p>Enter your account email and we’ll send you a link to choose a new password.</p>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="reset-email">Email address</label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                maxLength={254}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button className="button full-width" disabled={busy || !email.trim()}>
              {busy ? 'Sending…' : 'Send reset link'} <Arrow />
            </button>
          </form>
        )}
        <p className="switch-form">
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </section>
  );
}

/** Choose a new password from the emailed link; the token stays in the URL fragment. */
export function ResetPassword() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [expired, setExpired] = useState(!/^[A-Za-z0-9_-]{43}$/.test(token));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setFieldError('');
    try {
      await request('/auth/reset', { body: { token, password }, token: await csrf() });
      // The link is spent: drop it from the address bar and history.
      history.replaceState(null, '', '/reset-password');
      await refresh();
      navigate('/my-trips', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) setExpired(true);
      else if (e instanceof ApiError && e.fields?.password) setFieldError(e.fields.password);
      else setError(e instanceof Error ? e.message : 'The password could not be changed.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="auth-page single">
      <div className="auth-card">
        <h1>Choose a new password</h1>
        {expired ? (
          <>
            <p role="alert">This reset link has expired or was already used.</p>
            <Link className="button" to="/forgot-password">
              Get a new link <Arrow />
            </Link>
          </>
        ) : (
          <form noValidate onSubmit={save} aria-busy={busy}>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={password}
                maxLength={200}
                aria-invalid={!!fieldError}
                aria-describedby="new-password-hint"
                onChange={(e) => setPassword(e.target.value)}
              />
              <p id="new-password-hint" className="field-hint">
                At least 12 characters. A short phrase works well.
              </p>
              {fieldError ? <p className="field-error">{fieldError}</p> : null}
            </div>
            <button className="button full-width" disabled={busy || !password}>
              {busy ? 'Saving…' : 'Save and sign in'} <Arrow />
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
