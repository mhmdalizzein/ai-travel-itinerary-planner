import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, request, type Session, type User } from './api';
import { clearWorkingData } from './planner/storage';
import { dropOffline } from './planner/offline';

type AuthState = {
  user: User | null;
  ready: boolean;
  error: string;
  refresh: () => Promise<void>;
  submit: (mode: 'login' | 'register' | 'google', body: Record<string, string>) => Promise<void>;
  googleClientId: string | null;
  passwordReset: boolean;
  signOut: () => Promise<void>;
  post: <T>(path: string, body: unknown, signal?: AbortSignal) => Promise<T>;
};
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const requestVersion = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    setError('');
    try {
      const next = await request<Session>('/session');
      if (version === requestVersion.current) setSession(next);
    } catch (e) {
      if (version === requestVersion.current)
        setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      if (version === requestVersion.current) setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  // Recheck server sessions when returning to a tab (including logout elsewhere).
  useEffect(() => {
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  async function submit(mode: 'login' | 'register' | 'google', body: Record<string, string>) {
    const current = session ?? (await request<Session>('/session'));
    try {
      const next = await request<Session>(`/auth/${mode}`, { body, token: current.csrf_token });
      requestVersion.current++;
      // The reply carries the user and token; site settings (Google, email) stay as they were.
      setSession({ ...current, ...next });
      setError('');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 409)) await refresh();
      throw e;
    }
  }

  async function signOut() {
    if (!session) return;
    try {
      await request('/auth/logout', { body: {}, token: session.csrf_token });
      if (session.user) clearWorkingData(session.user.user_id);
      dropOffline();
      requestVersion.current++;
      setSession(null);
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) await refresh();
      throw e;
    }
  }

  async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const current = session ?? (await request<Session>('/session', { signal }));
    try {
      return await request<T>(path, { body, token: current.csrf_token, signal });
    } catch (e) {
      if (!signal?.aborted && e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        await refresh();
      }
      throw e;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        ready,
        error,
        refresh,
        submit,
        signOut,
        post,
        googleClientId: session?.google_client_id ?? null,
        passwordReset: session?.password_reset === true,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth needs AuthProvider.');
  return context;
}
