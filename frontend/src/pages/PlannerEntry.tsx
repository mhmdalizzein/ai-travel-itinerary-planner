import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';

// SessionGate restores the session before this destination is selected.
export function PlannerEntry({ goal }: { goal: 'details' | 'example' }) {
  const { user } = useAuth();
  return (
    <Navigate
      replace
      to={user ? `/start?goal=${goal === 'details' ? 'new' : 'example'}` : `/login?next=${goal}`}
    />
  );
}
