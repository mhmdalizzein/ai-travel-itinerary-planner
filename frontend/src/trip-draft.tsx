import { createContext, useContext, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { emptyTrip, type ReviewedTrip, type TripInput } from './trips';

type DraftContextValue = {
  input: TripInput;
  update: (patch: Partial<TripInput>) => void;
  reviewed: ReviewedTrip | null;
  review: (trip: ReviewedTrip) => void;
  reset: () => void;
};
const DraftContext = createContext<DraftContextValue | null>(null);

function TripDraftProvider({ children }: { children: ReactNode }) {
  const [input, setInput] = useState<TripInput>(emptyTrip);
  const [reviewed, setReviewed] = useState<ReviewedTrip | null>(null);
  const update = (patch: Partial<TripInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setReviewed(null);
  };
  const reset = () => {
    setInput(emptyTrip());
    setReviewed(null);
  };
  return (
    <DraftContext.Provider value={{ input, update, reviewed, review: setReviewed, reset }}>
      {children}
    </DraftContext.Provider>
  );
}

// Changing accounts (including sign-out/expiry) destroys the previous user's draft.
// Navigation inside the app retains it; closing or reloading does not persist it.
export function TripDraftScope({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <TripDraftProvider key={user?.user_id ?? 'guest'}>{children}</TripDraftProvider>;
}

export function useTripDraft() {
  const context = useContext(DraftContext);
  if (!context) throw new Error('useTripDraft needs TripDraftScope.');
  return context;
}
