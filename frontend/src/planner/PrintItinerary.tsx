import type { Plan } from './model';
import { durationLabel, estimate, minutes, money } from './model';
import { dateLabel } from '../trips';
import { cityOfDay, tripCities } from './cities';

/** Every day of the trip on paper. Hidden on screen; shown only when printing. */
export function PrintItinerary({ plan }: { plan: Plan }) {
  const currency = plan.details.currency_code;
  const multi = tripCities(plan).length > 1;
  return (
    <section className="print-only print-itinerary" aria-hidden="true">
      {plan.days.map((day, index) => {
        const cost = estimate(day.activities);
        return (
          <div className="print-day" key={day.day_date}>
            <h2>
              Day {index + 1} · {dateLabel(day.day_date)} ·{' '}
              {multi ? `${cityOfDay(plan, index).destination.city_name} · ` : ''}
              {day.day_title}
            </h2>
            {day.activities.length ? (
              <table>
                <tbody>
                  {day.activities.map((activity, n) => {
                    const price = estimate([activity]);
                    return (
                      <tr key={activity.activity_id}>
                        <td>
                          {activity.start_time}–{activity.end_time}
                        </td>
                        <td>
                          <strong>
                            {n + 1}. {activity.title}
                          </strong>
                          {activity.place ? <> · {activity.place.name}</> : null} ·{' '}
                          {durationLabel(minutes(activity.end_time) - minutes(activity.start_time))}
                        </td>
                        <td>
                          {price.unknown && !price.known ? '—' : money(price.known, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p>No stops planned.</p>
            )}
            {cost.known ? <p>Day estimate: {money(cost.known, currency)}</p> : null}
          </div>
        );
      })}
    </section>
  );
}
