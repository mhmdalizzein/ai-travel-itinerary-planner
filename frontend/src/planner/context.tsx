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
  /** Why the last automatic save failed; saving pauses until the trip changes or is saved. */
  saveError: string;
  /** The open trip was deleted from the account; it is saved again only when asked. */
  removedOpen: boolean;
  /** Counts changes to the open trip; saving (a new version stamp) does not count. */
  revision: () => number;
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
  const edits = useRef(0);
  const revision = useCallback(() => edits.current, []);
  const updatePlan = useCallback((next: Plan | null) => {
    edits.current += 1;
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
    });
  }, []);
  const [saved, setSaved] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(!!owner);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [workKept, setWorkKept] = useState(true);
  const savingNow = useRef(false);
  const [saveError, setSaveError] = useState('');
  // Trips deleted while open are not saved back automatically. The list is kept with the
  // working copy in this tab, so a refresh cannot bring a deleted trip back by auto-saving it.
  const removedKey = owner ? `itinerary.removed.${owner}` : '';
  const [removed, setRemovedState] = useState<ReadonlySet<string>>(() => {
    try {
      const stored = removedKey ? JSON.parse(sessionStorage.getItem(removedKey) ?? '[]') : [];
      return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
    } catch {
      return new Set();
    }
  });
  const setRemoved = useCallback(
    (next: (current: ReadonlySet<string>) => ReadonlySet<string>) =>
      setRemovedState((current) => {
        const value = next(current);
        try {
          if (removedKey) sessionStorage.setItem(removedKey, JSON.stringify([...value]));
        } catch {
          // Storage can be full or blocked; the in-memory list still protects this page.
        }
        return value;
      }),
    [removedKey],
  );
  const latest = useRef(plan);
  latest.current = plan;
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
  // A reload straight after a change can come before the effect above runs: keep the
  // newest plan when the page is hidden or left as well.
  useEffect(() => {
    if (!owner) return;
    const keep = () => {
      keepWorkingPlan(latest.current, owner);
    };
    window.addEventListener('pagehide', keep);
    return () => window.removeEventListener('pagehide', keep);
  }, [owner]);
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
    if (removed.has(plan.id))
      setRemoved((current) => new Set([...current].filter((id) => id !== plan.id)));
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
      // Changes made while this save was on its way are kept; they are saved next.
      if (latest.current === plan || asCopy) setPlan(response.trip);
      else
        setPlan((current) =>
          current && current.id === response.trip.id
            ? { ...current, version: response.trip.version, saved_at: response.trip.saved_at }
            : current,
        );
      setLoadError('');
      setSaveError('');
      if (planId === plan.id) bindPlan(response.trip.id);
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  }
  // Signed-in travellers' trips save themselves shortly after each change.
  useEffect(() => {
    if (!owner || !plan || !hasChanges || loading || saveError || removed.has(plan.id)) return;
    const timer = setTimeout(() => {
      save().catch((error) =>
        setSaveError(
          error instanceof Error ? error.message : 'The trip could not be saved. Try again.',
        ),
      );
    }, 1200);
    return () => clearTimeout(timer);
    // `save` is rebuilt each render; the plan and state below decide when to save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, plan, hasChanges, loading, saveError, removed]);
  useEffect(() => {
    setSaveError('');
  }, [plan?.id]);
  async function open(id: string) {
    if (!owner) throw new Error('Sign in to open your saved trips.');
    const response = await request<{ trip: Plan }>(`/trips?id=${encodeURIComponent(id)}`);
    if (!isPlan(response.trip)) throw new Error('This trip could not be read.');
    const found = response.trip;
    setSaved((current) => [found, ...current.filter((item) => item.id !== id)]);
    edits.current += 1;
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
    setRemoved((current) => new Set([...current, id]));
    try {
      await post('/trips/remove', { id, version: version ?? trip.version });
    } catch (error) {
      setRemoved((current) => new Set([...current].filter((item) => item !== id)));
      throw error;
    }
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
        saveError,
        removedOpen: !!plan && removed.has(plan.id),
        revision,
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
