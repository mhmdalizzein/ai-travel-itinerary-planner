import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { keepTripDraft, readTripDraft } from './planner/storage';
import { useAuth } from './auth';
import type { PlanningPreferences } from './planner/curated';
import { emptyTrip, type ReviewedTrip, type TripInput } from './trips';

type DraftContextValue = {
  preferences: PlanningPreferences;
  setPreferences: (next: PlanningPreferences) => void;
  input: TripInput;
  update: (patch: Partial<TripInput>) => void;
  reviewed: ReviewedTrip | null;
  review: (trip: ReviewedTrip) => void;
  reset: () => void;
  workKept: boolean;
  planId: string | null;
  bindPlan: (id: string | null) => void;
  syncPlan: (id: string, details: ReviewedTrip) => void;
};
let visitorDraft: ReturnType<typeof readTripDraft> = null;
const DraftContext = createContext<DraftContextValue | null>(null);

function TripDraftProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const owner = user?.user_id;
  const [restored] = useState(() => (owner ? (visitorDraft ?? readTripDraft(owner)) : null));
  const [preferences, setPreferences] = useState<PlanningPreferences>(
    () =>
      restored?.preferences ?? {
        focus: [],
        pace: 2,
        start: '09:30',
        walking: 'walk',
        avoid: [],
        exclude: '',
      },
  );
  // Every trip is planned in USD (owner's choice, 18 December); an older draft is moved over.
  const [input, setInput] = useState<TripInput>(() =>
    restored?.input ? { ...restored.input, currency_code: 'USD' } : emptyTrip(),
  );
  const [reviewed, setReviewed] = useState<ReviewedTrip | null>(restored?.reviewed ?? null);
  const [workKept, setWorkKept] = useState(true);
  const [planId, bindPlan] = useState<string | null>(restored?.planId ?? null);
  useEffect(() => {
    if (owner) {
      visitorDraft = null;
      setWorkKept(keepTripDraft(input, reviewed, planId, owner, preferences));
    } else
      visitorDraft =
        input.destination_text ||
        input.interests_text ||
        input.destination_id ||
        input.start_date ||
        input.end_date ||
        input.budget_amount ||
        input.interest_ids.length ||
        input.currency_code !== 'USD' ||
        reviewed
          ? { input, reviewed, planId, preferences }
          : null;
  }, [owner, input, reviewed, planId, preferences]);
  const update = (patch: Partial<TripInput>) => {
    bindPlan(null);
    setInput((current) => ({ ...current, ...patch }));
    setReviewed(null);
  };
  const reset = () => {
    setPreferences({ focus: [], pace: 2, start: '09:30', walking: 'walk', avoid: [], exclude: '' });
    bindPlan(null);
    setInput(emptyTrip());
    setReviewed(null);
  };
  const syncPlan = (id: string, details: ReviewedTrip) => {
    if (planId !== id) return;
    setInput((current) => ({
      ...current,
      destination_id: String(details.destination.destination_id),
      destination: details.destination,
      destination_text: `${details.destination.city_name}, ${details.destination.country_name ?? details.destination.country_code}`,
      start_date: details.start_date,
      end_date: details.end_date,
      budget_amount: details.budget_amount,
      currency_code: details.currency_code,
      interest_ids: details.interests.map((i) => i.interest_id),
    }));
    setReviewed(details);
  };
  return (
    <DraftContext.Provider
      value={{
        input,
        preferences,
        setPreferences,
        update,
        reviewed,
        review: setReviewed,
        reset,
        workKept,
        planId,
        bindPlan,
        syncPlan,
      }}
    >
      {children}
    </DraftContext.Provider>
  );
}

// Changing accounts (including sign-out/expiry) destroys the previous user's draft.
// Working drafts are kept only for the signed-in account in the current tab.
export function TripDraftScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <TripDraftProvider key={user?.user_id ?? 'guest'}>{children}</TripDraftProvider>;
}

export function useTripDraft() {
  const context = useContext(DraftContext);
  if (!context) throw new Error('useTripDraft needs TripDraftScope.');
  return context;
}
