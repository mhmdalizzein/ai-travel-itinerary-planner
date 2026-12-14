import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../auth';
import { request } from '../api';
import { useTripDraft } from '../trip-draft';
import type { Plan } from './model';
import { isPlan, keepWorkingPlan, readWorkingPlan } from './storage';

type Planner = {
  plan: Plan | null;
  setPlan: (plan: Plan | null) => void;
  saved: Plan[];
  save: (copy?: boolean) => Promise<void>;
  open: (id: string) => Promise<void>;
  remove: (id: string, version?: number) => Promise<void>;
  refreshSaved: () => Promise<void>;
  loading: boolean;
  loadError: string;
  hasChanges: boolean;
  saving: boolean;
  workKept: boolean;
};
let visitorPlan: Plan | null = null;
const PlannerContext = createContext<Planner | null>(null);
function PlannerProvider({ children }: { children: ReactNode }) {
  const { user, post } = useAuth();
  const { reviewed, planId, bindPlan } = useTripDraft();
  const owner = user?.user_id;
  const [plan, setPlan] = useState<Plan | null>(() =>
    owner ? (visitorPlan ?? readWorkingPlan(owner)) : null,
  );
  const updatePlan = useCallback(
    (next: Plan | null) =>
      setPlan((current) => {
        if (
          current &&
          next &&
          current.id === next.id &&
          current.planning?.routes === 'checked' &&
          next.planning?.routes === 'checked' &&
          current.planning.checkedAt === next.planning.checkedAt &&
          JSON.stringify(current.days.map((day) => day.activities)) !==
            JSON.stringify(next.days.map((day) => day.activities))
        ) {
          return {
            ...next,
            planning: { ...next.planning, routes: 'estimated', checkedAt: undefined },
          };
        }
        return next;
      }),
    [],
  );
  const [saved, setSaved] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(!!owner);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [workKept, setWorkKept] = useState(true);
  const savingNow = useRef(false);
  const refreshSaved = useCallback(async () => {
    if (!owner) return;
    setLoading(true);
    try {
      const response = await request<{ trips: Plan[] }>('/trips');
      if (!Array.isArray(response.trips) || !response.trips.every(isPlan))
        throw new Error('Your saved trips could not be read. Try again.');
      setSaved(response.trips);
      setLoadError('');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Your trips could not load.');
    } finally {
      setLoading(false);
    }
  }, [owner]);
  useEffect(() => {
    void refreshSaved();
    const focus = () => {
      void refreshSaved();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [refreshSaved]);
  useEffect(() => {
    if (owner) {
      visitorPlan = null;
      setWorkKept(keepWorkingPlan(plan, owner));
    } else visitorPlan = plan;
  }, [owner, plan]);
  const previous = plan ? saved.find((item) => item.id === plan.id) : undefined;
  const hasChanges = !!plan && (!previous || JSON.stringify(plan) !== JSON.stringify(previous));
  useEffect(() => {
    if (workKept || !hasChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [workKept, hasChanges]);
  async function save(asCopy = false) {
    if (!owner || !plan) throw new Error('Sign in and open a trip before saving.');
    if (savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    try {
      const candidate = asCopy
        ? {
            ...plan,
            id: `trip-${crypto.randomUUID()}`,
            title: `${plan.title.slice(0, 110)} (copy)`,
            saved_at: undefined,
            version: undefined,
          }
        : plan;
      const response = await post<{ trip: Plan }>('/trips/save', {
        plan: candidate,
        expected_version: candidate.version ?? null,
      });
      if (!isPlan(response.trip))
        throw new Error(
          'The saved trip response could not be read. Refresh My trips before retrying.',
        );
      setSaved((current) => [
        response.trip,
        ...current.filter((item) => item.id !== response.trip.id),
      ]);
      setPlan(response.trip);
      setLoadError('');
      if (planId === plan.id) bindPlan(response.trip.id);
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  }
  async function open(id: string) {
    if (!owner) throw new Error('Sign in to open your saved trips.');
    const response = await request<{ trip: Plan }>(`/trips?id=${encodeURIComponent(id)}`);
    if (!isPlan(response.trip)) throw new Error('This trip could not be read.');
    const found = response.trip;
    setSaved((current) => [found, ...current.filter((item) => item.id !== id)]);
    setPlan(found);
    if (
      reviewed &&
      reviewed.destination.destination_id === found.details.destination.destination_id &&
      reviewed.start_date === found.details.start_date &&
      reviewed.end_date === found.details.end_date &&
      reviewed.budget_amount === found.details.budget_amount &&
      reviewed.currency_code === found.details.currency_code
    )
      bindPlan(found.id);
    else bindPlan(null);
  }
  async function remove(id: string, version?: number) {
    const trip = saved.find((item) => item.id === id);
    if (!owner || !trip) throw new Error('Refresh My trips and try again.');
    await post('/trips/remove', { id, version: version ?? trip.version });
    setSaved((current) => current.filter((item) => item.id !== id));
    if (plan?.id === id) setPlan({ ...plan, saved_at: undefined, version: undefined });
  }
  return (
    <PlannerContext.Provider
      value={{
        plan,
        setPlan: updatePlan,
        saved,
        save,
        open,
        remove,
        refreshSaved,
        loading,
        loadError,
        hasChanges,
        saving,
        workKept,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}
export function PlannerScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <PlannerProvider key={user?.user_id ?? 'anonymous'}>{children}</PlannerProvider>;
}
export function usePlanner() {
  const value = useContext(PlannerContext);
  if (!value) throw new Error('usePlanner needs PlannerScope.');
  return value;
}
