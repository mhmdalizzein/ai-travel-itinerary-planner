import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { PlanningSummary } from '../planner/PlanningSummary';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import { downloadFile } from '../planner/download';
import { planText } from '../planner/model';
export function Itinerary() {
  const { plan } = usePlanner();
  if (!plan) return <EmptyPlan />;
  return (
    <PlanLayout section="overview">
      <ItineraryPreview />
      {plan.planning ? (
        <details className="route-details">
          <summary>Sources &amp; route checks</summary>
          <PlanningSummary />
        </details>
      ) : null}
      <div className="itinerary-export">
        <button
          className="text-button"
          onClick={() =>
            downloadFile(
              `${plan.details.destination.city_name.toLowerCase()}-itinerary.txt`,
              planText(plan),
            )
          }
        >
          Download itinerary
        </button>
      </div>
    </PlanLayout>
  );
}
