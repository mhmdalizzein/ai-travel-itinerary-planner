import { usePlanner } from '../planner/context';
import { useAuth } from '../auth';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { PlanningSummary } from '../planner/PlanningSummary';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import { TripTools } from '../planner/TripTools';
import { TripChecklist } from '../planner/TripChecklist';
import { GettingThere } from '../planner/GettingThere';
import { PrintItinerary } from '../planner/PrintItinerary';

export function Itinerary() {
  const { plan, saved } = usePlanner();
  const { user } = useAuth();
  if (!plan) return <EmptyPlan />;
  return (
    <PlanLayout section="overview">
      <TripTools plan={plan} linkable={!!user && saved.some((trip) => trip.id === plan.id)} />
      <TripChecklist plan={plan} />
      <GettingThere plan={plan} />
      <ItineraryPreview />
      <PrintItinerary plan={plan} />
      {plan.planning ? (
        <details className="route-details">
          <summary>Sources &amp; route checks</summary>
          <PlanningSummary />
        </details>
      ) : null}
    </PlanLayout>
  );
}
