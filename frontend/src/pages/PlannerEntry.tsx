import { Navigate } from 'react-router-dom';
export function PlannerEntry({ goal }: { goal: 'details' | 'example' }) {
  return <Navigate replace to={`/start?goal=${goal === 'details' ? 'new' : 'example'}`} />;
}
