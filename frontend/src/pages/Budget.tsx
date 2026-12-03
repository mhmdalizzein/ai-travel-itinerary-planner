import { Navigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { allActivities, cents, estimate, money, type Category } from '../planner/model';

const categories: { code: Category; name: string; description: string }[] = [
  { code: 'activity', name: 'Activities', description: 'Visits, sights, and things to do' },
  { code: 'food', name: 'Food', description: 'Meals, coffee, and breaks along the way' },
  { code: 'local_travel', name: 'Local travel', description: 'Incoming journeys to each stop' },
];
export function Budget() {
  const { plan } = usePlanner();
  if (!plan) return <Navigate to="/workspace" replace />;
  const activities = allActivities(plan),
    total = estimate(activities),
    budget = cents(plan.details.budget_amount),
    left = budget - total.known,
    currency = plan.details.currency_code;
  return (
    <PlanLayout section="budget">
      <div className="budget-intro">
        <p className="eyebrow">KEEPING AN EYE ON THE DETAILS</p>
        <h2>A little clarity on cost.</h2>
        <p>Illustrative estimates for one traveler. Flights and accommodation are separate.</p>
      </div>
      <div className="budget-summary">
        <div>
          <span>Your budget</span>
          <strong>{money(budget, currency)}</strong>
        </div>
        <div>
          <span>{total.unknown ? 'Known subtotal' : 'Trip estimate'}</span>
          <strong data-testid="budget-total">{money(total.known, currency)}</strong>
        </div>
        <div className={left < 0 ? 'over-budget' : ''}>
          <span>
            {left < 0 ? 'Over budget' : total.unknown ? 'Provisional amount left' : 'Amount left'}
          </span>
          <strong data-testid="budget-remaining">{money(Math.abs(left), currency)}</strong>
        </div>
      </div>
      {total.unknown ? (
        <p className="form-error" role="status">
          {total.unknown} cost {total.unknown === 1 ? 'component is' : 'components are'} unknown.
          The known subtotal is incomplete; missing estimates are not counted as free.
        </p>
      ) : null}
      {left < 0 ? (
        <p className="form-error" role="status">
          Known costs exceed the budget. Review your activities before keeping this plan.
        </p>
      ) : null}
      <div className="budget-grid">
        <section className="cost-breakdown">
          <h3>By category</h3>
          {categories.map((category) => {
            const cost = estimate(activities, category.code);
            return (
              <div className="category-row" key={category.code}>
                <div>
                  <h4>{category.name}</h4>
                  <p>{category.description}</p>
                </div>
                <strong data-testid={`category-${category.code}`}>
                  {money(cost.known, currency)}
                </strong>
                {cost.unknown ? (
                  <span className="unknown-count">{cost.unknown} unknown</span>
                ) : null}
                <div className="cost-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${total.known ? Math.min(100, (cost.known / total.known) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </section>
        <section className="daily-costs">
          <h3>Day by day</h3>
          {plan.days.map((day, index) => {
            const cost = estimate(day.activities);
            return (
              <div key={day.day_date}>
                <span>
                  Day {index + 1}
                  <small>{day.day_title}</small>
                </span>
                <strong>
                  {money(cost.known, currency)}
                  {cost.unknown ? ' + unknown' : ''}
                </strong>
              </div>
            );
          })}
          <p>
            Prices are illustrative, not current booking quotes. A known free component is 0;
            unknown prices remain separate.
          </p>
        </section>
      </div>
    </PlanLayout>
  );
}
