import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { isDemo } from './config';
import { keepTripDraft, readTripDraft } from './planner/storage';
import { useAuth } from './auth';
import { emptyTrip, type ReviewedTrip, type TripInput } from './trips';

type DraftContextValue = {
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
const DraftContext = createContext<DraftContextValue | null>(null);

function TripDraftProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const guest = isDemo && user?.kind === 'guest';
  const [restored] = useState(() => (guest ? readTripDraft() : null));
  const [input, setInput] = useState<TripInput>(() => restored?.input ?? emptyTrip());
  const [reviewed, setReviewed] = useState<ReviewedTrip | null>(restored?.reviewed ?? null);
  const [workKept, setWorkKept] = useState(true);
  const [planId, bindPlan] = useState<string | null>(restored?.planId ?? null);
  useEffect(() => {
    if (guest) setWorkKept(keepTripDraft(input, reviewed, planId));
  }, [guest, input, reviewed, planId]);
  const update = (patch: Partial<TripInput>) => {
    bindPlan(null);
    setInput((current) => ({ ...current, ...patch }));
    setReviewed(null);
  };
  const reset = () => {
    bindPlan(null);
    setInput(emptyTrip());
    setReviewed(null);
  };
  const syncPlan = (id: string, details: ReviewedTrip) => {
    if (planId !== id) return;
    setInput({
      destination_id: String(details.destination.destination_id),
      start_date: details.start_date,
      end_date: details.end_date,
      budget_amount: details.budget_amount,
      currency_code: details.currency_code,
      interest_ids: details.interests.map((i) => i.interest_id),
    });
    setReviewed(details);
  };
  return (
    <DraftContext.Provider
      value={{
        input,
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
// Guest work survives refresh in this tab. Connected account drafts stay in memory.
export function TripDraftScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <TripDraftProvider key={user?.user_id ?? 'guest'}>{children}</TripDraftProvider>;
}

export function useTripDraft() {
  const context = useContext(DraftContext);
  if (!context) throw new Error('useTripDraft needs TripDraftScope.');
  return context;
}
