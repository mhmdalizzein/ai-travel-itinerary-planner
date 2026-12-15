import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { PlanningSummary } from '../planner/PlanningSummary';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import { TripTools } from '../planner/TripTools';
import { PrintItinerary } from '../planner/PrintItinerary';

export function Itinerary() {
  const { plan } = usePlanner();
  if (!plan) return <EmptyPlan />;
  return (
    <PlanLayout section="overview">
      <TripTools plan={plan} />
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
