import { createContext, useContext, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { isDemo } from '../config';
import type { Plan } from './model';
import { savedPlans, writeSavedPlans } from './storage';

type Planner = {
  plan: Plan | null;
  setPlan: (plan: Plan) => void;
  saved: Plan[];
  save: () => void;
  open: (id: string) => void;
  remove: (id: string) => void;
  hasChanges: boolean;
};
const PlannerContext = createContext<Planner | null>(null);

export function PlannerScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [saved, setSaved] = useState<Plan[]>(() =>
    isDemo && user ? savedPlans(user.user_id) : [],
  );
  function save() {
    if (!user || !plan) throw new Error('Open a trip before saving.');
    const copy = structuredClone({ ...plan, saved_at: new Date().toISOString() });
    const next = [copy, ...saved.filter((item) => item.id !== copy.id)];
    writeSavedPlans(user.user_id, next);
    setSaved(next);
    setPlan(copy);
  }
  function open(id: string) {
    const found = saved.find((item) => item.id === id);
    if (found) setPlan(structuredClone(found));
  }
  function remove(id: string) {
    if (!user) return;
    const next = saved.filter((item) => item.id !== id);
    writeSavedPlans(user.user_id, next);
    setSaved(next);
    if (plan?.id === id) setPlan(null);
  }
  const previous = plan ? saved.find((item) => item.id === plan.id) : undefined;
  const hasChanges = !!plan && (!previous || JSON.stringify(plan) !== JSON.stringify(previous));
  return (
    <PlannerContext.Provider value={{ plan, setPlan, saved, save, open, remove, hasChanges }}>
      {children}
    </PlannerContext.Provider>
  );
}
export function usePlanner() {
  const context = useContext(PlannerContext);
  if (!context) throw new Error('usePlanner needs PlannerScope.');
  return context;
}
