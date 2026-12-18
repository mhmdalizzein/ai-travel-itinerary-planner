import { Link } from 'react-router-dom';
import { useState } from 'react';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import {
  allActivities,
  categoryNames,
  cents,
  estimate,
  isSample,
  money,
  priciestDay,
  unplannedDays,
  type Category,
} from '../planner/model';
import { dateLabel } from '../trips';
import { cityOfDay, cityPlan, tripCities } from '../planner/cities';
const categories: Category[] = ['activity', 'food', 'local_travel'];
export function Budget() {
  const { plan } = usePlanner();
  const [onlyMissing, setOnlyMissing] = useState(false);
  if (!plan) return <EmptyPlan />;
  const activities = allActivities(plan),
    total = estimate(activities),
    budget = cents(plan.details.budget_amount),
    left = budget - total.known,
    currency = plan.details.currency_code,
    missingDays = unplannedDays(plan);
  const rows = plan.days.flatMap((day, dayIndex) =>
    day.activities.map((activity) => ({ activity, dayIndex })),
  );
  const shown = onlyMissing
    ? rows.filter(({ activity }) => activity.costs.some((c) => c.estimated_amount === null))
    : rows;
  return (
    <PlanLayout section="budget">
      <div className="budget-title">
        <div>
          <h2>Budget</h2>
          <p>Activities, food and getting around. Flights and hotels aren’t included.</p>
        </div>
        <Link className="text-link" to="/itinerary#trip-chat">
          Ask to change budget
        </Link>
      </div>
      <section
        className={`budget-overview ${left < 0 ? 'over-budget' : ''}`}
        aria-label="Trip budget summary"
      >
        <div className="budget-primary">
          <span>{total.unknown || missingDays ? 'Known subtotal' : 'Trip estimate'}</span>
          <strong data-testid="budget-total">{money(total.known, currency)}</strong>
          <p>of {money(budget, currency)} budget</p>
        </div>
        <div className="budget-balance">
          <span>
            {left < 0
              ? 'Over budget'
              : total.unknown || missingDays
                ? 'Provisional amount left'
                : 'Amount left'}
          </span>
          <strong data-testid="budget-remaining">{money(Math.abs(left), currency)}</strong>
        </div>
        <div
          className="budget-meter"
          role="progressbar"
          aria-label="Known costs against budget"
          aria-valuemin={0}
          aria-valuemax={Math.max(1, budget)}
          aria-valuenow={Math.min(total.known, Math.max(1, budget))}
          aria-valuetext={`${money(total.known, currency)} known costs against ${money(budget, currency)} budget`}
        >
          <span
            style={{
              width: `${budget ? Math.min(100, (total.known / budget) * 100) : total.known ? 100 : 0}%`,
            }}
          />
        </div>
      </section>
      {total.unknown || missingDays ? (
        <div className="budget-notice" role="status">
          {total.unknown ? (
            <p>
              {total.unknown} {total.unknown === 1 ? 'estimate is' : 'estimates are'} missing. Blank
              prices are not counted as free.
            </p>
          ) : null}
          {missingDays ? (
            <p>
              {missingDays} {missingDays === 1 ? 'day has' : 'days have'} no stops yet. Their costs
              are not included.
            </p>
          ) : null}
        </div>
      ) : null}
      {left < 0 ? (
        <p className="budget-notice warning" role="status">
          Known costs are {money(-left, currency)} over budget. You can adjust the budget or review
          your stops.
          {priciestDay(plan) ? (
            <>
              {' '}
              <Link
                to={{
                  pathname: '/itinerary',
                  search: `?day=${priciestDay(plan)}`,
                  hash: '#trip-chat',
                }}
                state={{ chatDraft: `Make day ${priciestDay(plan)} cheaper with free places` }}
              >
                Make day {priciestDay(plan)} cheaper ↓
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {tripCities(plan).length > 1 ? (
        <section className="city-costs" aria-labelledby="city-costs-title">
          <h3 id="city-costs-title">By city</h3>
          <table className="cost-table">
            <thead>
              <tr>
                <th scope="col">City</th>
                <th scope="col">Days</th>
                <th scope="col">Known cost</th>
                <th scope="col">A day</th>
                <th scope="col">Missing</th>
              </tr>
            </thead>
            <tbody>
              {tripCities(plan).map((city) => {
                const part = cityPlan(plan, city.index).plan;
                const cost = estimate(allActivities(part));
                const days = part.days.length;
                return (
                  <tr key={city.index}>
                    <th scope="row">{city.destination.city_name}</th>
                    <td>{days}</td>
                    <td data-testid={`city-cost-${city.index}`}>{money(cost.known, currency)}</td>
                    <td>{days ? money(Math.round(cost.known / days), currency) : '—'}</td>
                    <td>{cost.unknown || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="flight-note">
            The day you change city includes the journey; its fare is to confirm, so it isn’t
            counted.
          </p>
        </section>
      ) : null}
      <div className="budget-grid">
        <section className="cost-breakdown">
          <h3>By category</h3>
          <table className="cost-table">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Known cost</th>
                <th scope="col">Missing</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((code) => {
                const cost = estimate(activities, code);
                return (
                  <tr key={code}>
                    <th scope="row">
                      <span className={`category-dot ${code}`} />
                      {categoryNames[code]}
                    </th>
                    <td data-testid={`category-${code}`}>{money(cost.known, currency)}</td>
                    <td>{cost.unknown || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="category-chart" aria-hidden="true">
            {categories.map((code) => (
              <span
                className={code}
                key={code}
                style={{
                  width: `${total.known ? (estimate(activities, code).known / total.known) * 100 : 0}%`,
                }}
              />
            ))}
          </div>
        </section>
        <section className="daily-costs">
          <h3>By day</h3>
          <ol>
            {plan.days.map((day, index) => {
              const cost = estimate(day.activities);
              return (
                <li key={day.day_date}>
                  <Link to={`/itinerary/day/${index + 1}`}>
                    <span>
                      Day {index + 1}
                      <small>
                        {dateLabel(day.day_date)} ·{' '}
                        {tripCities(plan).length > 1
                          ? `${cityOfDay(plan, index).destination.city_name} · `
                          : ''}
                        {day.day_title}
                      </small>
                    </span>
                    <strong>
                      {day.activities.length ? money(cost.known, currency) : 'Not planned'}
                      {cost.unknown ? <small>{cost.unknown} missing</small> : null}
                    </strong>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      <details className="cost-ledger">
        <summary>
          All cost estimates{' '}
          <span>
            {activities.length} {activities.length === 1 ? 'stop' : 'stops'}
          </span>
        </summary>
        <label className="filter-checkbox">
          <input
            type="checkbox"
            checked={onlyMissing}
            onChange={(e) => setOnlyMissing(e.target.checked)}
          />
          Only show missing estimates
        </label>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Activity cost estimates"
        >
          <table className="cost-table">
            <thead>
              <tr>
                <th scope="col">Stop</th>
                {categories.map((code) => (
                  <th scope="col" key={code}>
                    {categoryNames[code]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ activity, dayIndex }) => (
                <tr key={activity.activity_id}>
                  <th scope="row">
                    <Link to={`/itinerary?day=${dayIndex + 1}#trip-chat`}>{activity.title}</Link>
                    <small>Day {dayIndex + 1}</small>
                  </th>
                  {categories.map((code) => {
                    const cost = activity.costs.find((c) => c.category === code);
                    return (
                      <td key={code}>
                        {!cost ? (
                          <span aria-label="Not included">—</span>
                        ) : cost.estimated_amount === null ? (
                          <span className="missing-price">Unknown</span>
                        ) : (
                          money(cents(cost.estimated_amount), currency)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!shown.length ? (
          <p className="ledger-empty">
            {onlyMissing
              ? 'No missing estimates in this itinerary.'
              : 'Add activities to see their costs here.'}
          </p>
        ) : null}
      </details>
      <p className="budget-source-note">
        {isSample(plan) ? 'Example prices are illustrative.' : 'All amounts are estimates.'} Check
        current prices before you travel.
      </p>
    </PlanLayout>
  );
}
