import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ApiError, request, type Session } from '../api';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';

/** Opened from the confirmation email: confirms the address once, then forgets the link. */
export function VerifyEmail() {
  // Each link is its own confirmation, even when only the #token part changes.
  const { hash } = useLocation();
  return <Confirm key={hash} hash={hash} />;
}

function Confirm({ hash }: { hash: string }) {
  const { user, refresh } = useAuth();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token') ?? '');
  const [state, setState] = useState<'working' | 'done' | 'expired' | 'error'>(() =>
    /^[A-Za-z0-9_-]{43}$/.test(token) ? 'working' : 'expired',
  );
  const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (state !== 'working' || started.current) return;
    started.current = true;
    (async () => {
      try {
        const session = await request<Session>('/session');
        await request('/auth/verify-email', { body: { token }, token: session.csrf_token });
        // The link is spent: drop it from the address bar and history.
        history.replaceState(null, '', '/verify-email');
        setState('done');
        await refresh();
      } catch (e) {
        if (e instanceof ApiError && e.status === 410) setState('expired');
        else {
          setError(e instanceof Error ? e.message : 'Try again.');
          setState('error');
        }
      }
    })();
  }, [state, token, refresh]);
  return (
    <section className="auth-page single">
      <div className="auth-card" aria-live="polite">
        <h1>Confirm your email</h1>
        {state === 'working' ? (
          <p role="status">Confirming…</p>
        ) : state === 'done' ? (
          <>
            <p role="status">Your email is confirmed. Thank you.</p>
            <Link className="button" to={user ? '/my-trips' : '/login'}>
              {user ? 'Go to my trips' : 'Sign in'} <Arrow />
            </Link>
          </>
        ) : state === 'expired' ? (
          <>
            <p role="alert">
              This confirmation link has expired or was already used.{' '}
              {user
                ? 'Use “Send a new link” at the top of the page.'
                : 'Sign in to ask for a new one.'}
            </p>
            {user ? null : (
              <Link className="button" to="/login">
                Sign in <Arrow />
              </Link>
            )}
          </>
        ) : (
          <p role="alert">{error}</p>
        )}
      </div>
    </section>
  );
}
