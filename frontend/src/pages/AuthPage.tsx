import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';
import { isDemo } from '../config';
import { accountEntry } from '../account-entry';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, submit } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const entry = accountEntry(params);
  const register = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const feedback = useRef<HTMLDivElement>(null);
  if (user && user.kind !== 'guest') return <Navigate to={entry.destination} replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields: Record<string, string> = {};
    if (register && (!name.trim() || name.trim().length > 100))
      fields.full_name = 'Enter your name using 1–100 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      fields.email = 'Enter a valid email address.';
    if (!password) fields.password = 'Enter your password.';
    else if (
      register &&
      ([...password].length < 12 || new TextEncoder().encode(password).length > 72)
    )
      fields.password =
        [...password].length < 12
          ? 'Use at least 12 characters.'
          : 'This password is too long. Try a shorter phrase.';
    setErrors(fields);
    if (Object.keys(fields).length) {
      setMessage('Please check the highlighted fields.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await submit(mode, { full_name: name.trim(), email: email.trim(), password });
      setPassword('');
      navigate(entry.destination, { replace: true });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Please try again.');
      setErrors(e instanceof ApiError ? e.fields : {});
      // Keep the other inputs for retry. Passwords never leave component memory.
      setPassword('');
      requestAnimationFrame(() => feedback.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-layout">
      <aside className="auth-aside">
        <h1>{register ? 'Create an account' : 'Sign in'}</h1>
        <p>
          {register
            ? 'Keep your trip details with your account.'
            : 'Use your email and password to return to your workspace.'}
        </p>
        {isDemo ? (
          <div className="account-availability">
            <h2>Account availability</h2>
            <p>
              Online sign-in and account creation are not available on this site yet. Continue as a
              guest to plan and save trips in this browser.
            </p>
          </div>
        ) : null}
      </aside>
      <div className="auth-card">
        <h2>{register ? 'Your details' : 'Account details'}</h2>
        <p className="form-intro">
          {register
            ? 'Complete the fields below to create your account.'
            : 'Enter your email and password to continue.'}
        </p>
        <form noValidate onSubmit={handleSubmit} aria-busy={busy}>
          {message ? (
            <div ref={feedback} tabIndex={-1} className="form-error" role="alert">
              {message}
            </div>
          ) : null}
          <fieldset disabled={busy}>
            {register ? (
              <div className="field">
                <label htmlFor="full_name">Your name</label>
                <input
                  id="full_name"
                  name="full_name"
                  autoComplete="name"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={!!errors.full_name}
                  aria-describedby={errors.full_name ? 'name-error' : undefined}
                  required
                />
                {errors.full_name ? (
                  <p id="name-error" className="field-error">
                    {errors.full_name}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                required
              />
              {errors.email ? (
                <p id="email-error" className="field-error">
                  {errors.email}
                </p>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={!!errors.password}
                  aria-describedby={
                    [register ? 'password-hint' : '', errors.password ? 'password-error' : '']
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {register ? (
                <p id="password-hint" className="field-hint">
                  At least 12 characters. A short phrase works well.
                </p>
              ) : null}
              {errors.password ? (
                <p id="password-error" className="field-error">
                  {errors.password}
                </p>
              ) : null}
            </div>
            <button type="submit" className="button full-width">
              {busy
                ? register
                  ? 'Creating your account…'
                  : 'Signing in…'
                : register
                  ? 'Create account'
                  : 'Sign in'}
              <Arrow />
            </button>
          </fieldset>
        </form>
        <p className="switch-form">
          {register ? 'Already have an account?' : 'New here?'}{' '}
          <Link to={`${register ? '/login' : '/register'}${entry.query}`}>
            {register ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
        {isDemo ? (
          <div className="auth-guest-choice">
            <p>Continue without an account</p>
            <Link className="button secondary full-width" to={entry.guestPath}>
              Continue as guest <Arrow />
            </Link>
            <small>No email or password needed. Saved trips stay in this browser.</small>
          </div>
        ) : null}
      </div>
    </section>
  );
}
