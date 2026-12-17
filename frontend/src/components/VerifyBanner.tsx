import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth';

/** A gentle reminder until the account's email is confirmed. Nothing is blocked. */
export function VerifyBanner() {
  const { user, post, passwordReset } = useAuth();
  const { pathname } = useLocation();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user || user.email_verified !== false || !passwordReset || pathname === '/verify-email')
    return null;
  async function resend() {
    setBusy(true);
    try {
      const reply = await post<{ message: string }>('/auth/resend-verification', {});
      setStatus(reply.message);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'The link could not be sent. Try again later.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="verify-banner" role="region" aria-label="Confirm your email">
      <p>
        Please confirm your email: we sent a link to <strong>{user.email}</strong>.
      </p>
      <button type="button" className="text-button" onClick={() => void resend()} disabled={busy}>
        {busy ? 'Sending…' : 'Send a new link'}
      </button>
      {status ? (
        <p className="verify-status" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
