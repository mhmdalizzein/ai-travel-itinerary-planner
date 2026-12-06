import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { isDemo } from '../config';
import type { Plan } from './model';
import {
  keepWorkingPlan,
  readWorkingPlan,
  readSavedState,
  storageKey,
  writeSavedPlans,
  withStorageLock,
} from './storage';

type Planner = {
  plan: Plan | null;
  setPlan: (plan: Plan | null) => void;
  saved: Plan[];
  save: (copy?: boolean) => Promise<void>;
  open: (id: string) => void;
  remove: (id: string) => Promise<void>;
  importTrips: (plans: Plan[]) => Promise<number>;
  repair: () => Promise<void>;
  clearSaved: () => Promise<void>;
  hasChanges: boolean;
  saving: boolean;
  storageError: string;
  workKept: boolean;
};
const PlannerContext = createContext<Planner | null>(null);
export function PlannerScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { reviewed, planId, bindPlan } = useTripDraft();
  const guest = isDemo && user?.kind === 'guest';
  const [plan, setPlan] = useState<Plan | null>(() => (guest ? readWorkingPlan() : null));
  const [snapshot, setSnapshot] = useState(() =>
    isDemo && user ? readSavedState(user.user_id) : { plans: [] as Plan[], error: '' },
  );
  const [saving, setSaving] = useState(false);
  const [workKept, setWorkKept] = useState(true);
  const refreshSaved = useCallback(() => {
    if (isDemo && user) setSnapshot(readSavedState(user.user_id));
  }, [user?.user_id]);
  useEffect(() => {
    const storage = (event: StorageEvent) => {
      if (user && (event.key === storageKey(user.user_id) || event.key === null)) refreshSaved();
    };
    window.addEventListener('storage', storage);
    window.addEventListener('focus', refreshSaved);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', refreshSaved);
    };
  }, [user?.user_id, refreshSaved]);
  useEffect(() => {
    if (guest) setWorkKept(keepWorkingPlan(plan));
  }, [guest, plan]);
  const saved = snapshot.plans;
  const previous = plan ? saved.find((item) => item.id === plan.id) : undefined;
  const hasChanges = !!plan && (!previous || JSON.stringify(plan) !== JSON.stringify(previous));
  useEffect(() => {
    if (workKept || !hasChanges) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [workKept, hasChanges]);
  async function save(asCopy = false) {
    if (!user || !plan) throw new Error('Open a trip before saving.');
    if (saving) return;
    setSaving(true);
    try {
      await withStorageLock(user.user_id, () => {
        const current = readSavedState(user.user_id);
        if (current.error) throw new Error(current.error);
        const latest = current.plans.find((item) => item.id === plan.id);
        if (
          !asCopy &&
          ((latest && latest.saved_at !== plan.saved_at) || (!latest && plan.saved_at))
        )
          throw new Error(
            'This trip was updated in another tab. Open the latest saved version, or save your work as a new copy.',
          );
        const copy = structuredClone({
          ...plan,
          ...(asCopy
            ? { id: `trip-${crypto.randomUUID()}`, title: `${plan.title.slice(0, 110)} (copy)` }
            : {}),
          saved_at: new Date(
            Math.max(Date.now(), latest?.saved_at ? Date.parse(latest.saved_at) + 1 : 0),
          ).toISOString(),
        });
        const next = [copy, ...current.plans.filter((item) => item.id !== copy.id)];
        writeSavedPlans(user.user_id, next);
        setSnapshot({ plans: next, error: '' });
        setPlan(copy);
        if (planId === plan.id) bindPlan(copy.id);
      });
    } finally {
      setSaving(false);
    }
  }
  function open(id: string) {
    if (!user) return;
    const current = readSavedState(user.user_id);
    setSnapshot(current);
    const found = current.plans.find((item) => item.id === id);
    if (!found)
      throw new Error('That saved copy is no longer here. Refresh the list and try again.');
    setPlan(structuredClone(found));
    if (
      reviewed &&
      reviewed.destination.destination_id === found.details.destination.destination_id &&
      reviewed.start_date === found.details.start_date &&
      reviewed.end_date === found.details.end_date &&
      reviewed.currency_code === found.details.currency_code &&
      reviewed.budget_amount === found.details.budget_amount &&
      reviewed.interests.length === found.details.interests.length &&
      reviewed.interests.every((i) =>
        found.details.interests.some((j) => j.interest_id === i.interest_id),
      )
    )
      bindPlan(found.id);
    else bindPlan(null);
  }
  async function remove(id: string) {
    if (!user) return;
    await withStorageLock(user.user_id, () => {
      const current = readSavedState(user.user_id);
      if (current.error) throw new Error(current.error);
      const next = current.plans.filter((item) => item.id !== id);
      writeSavedPlans(user.user_id, next);
      setSnapshot({ plans: next, error: '' });
      // Removing a browser copy never discards the open working version.
    });
  }
  async function importTrips(trips: Plan[]) {
    if (!user) return 0;
    return withStorageLock(user.user_id, () => {
      const current = readSavedState(user.user_id);
      if (current.error) throw new Error(current.error);
      const next = [...current.plans];
      let count = 0;
      for (const trip of trips) {
        const identical = next.some(
          (p) =>
            JSON.stringify({ ...p, saved_at: undefined }) ===
            JSON.stringify({ ...trip, saved_at: undefined }),
        );
        if (identical) continue;
        const collision = next.some((p) => p.id === trip.id);
        next.unshift(
          structuredClone({
            ...trip,
            ...(collision ? { id: `trip-${crypto.randomUUID()}` } : {}),
            saved_at: new Date().toISOString(),
          }),
        );
        count++;
      }
      writeSavedPlans(user.user_id, next);
      setSnapshot({ plans: next, error: '' });
      return count;
    });
  }
  async function repair() {
    if (!user) return;
    await withStorageLock(user.user_id, () => {
      const current = readSavedState(user.user_id);
      writeSavedPlans(user.user_id, current.plans, true);
      setSnapshot({ plans: current.plans, error: '' });
    });
  }
  async function clearSaved() {
    if (!user) return;
    await withStorageLock(user.user_id, () => {
      writeSavedPlans(user.user_id, []);
      setSnapshot({ plans: [], error: '' });
    });
  }
  return (
    <PlannerContext.Provider
      value={{
        plan,
        setPlan,
        saved,
        save,
        open,
        remove,
        importTrips,
        repair,
        clearSaved,
        hasChanges,
        saving,
        storageError: snapshot.error,
        workKept,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}
export function usePlanner() {
  const context = useContext(PlannerContext);
  if (!context) throw new Error('usePlanner needs PlannerScope.');
  return context;
}
