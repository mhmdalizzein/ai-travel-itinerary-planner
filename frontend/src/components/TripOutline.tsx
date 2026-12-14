import { useEffect, useState } from 'react';
import { destinationPhoto, destinationMedia } from '../data/destinations';
import { budgetGuide } from '../trip-budget';
import { cityLabel, dateLabel, dayCount, type Catalog, type TripInput } from '../trips';

export function TripOutline({ input, catalog }: { input: TripInput; catalog: Catalog | null }) {
  const [expanded, setExpanded] = useState(() => window.matchMedia('(min-width: 801px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)');
    const resize = () => setExpanded(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  const city =
    input.destination ??
    catalog?.destinations.find((city) => String(city.destination_id) === input.destination_id);
  const count = dayCount(input.start_date, input.end_date);
  const days = count !== null && catalog && count <= catalog.rules.max_days ? count : null;
  const currency = catalog?.currencies.find((currency) => currency.code === input.currency_code);
  const budget = budgetGuide(input.budget_amount, currency, days);
  const interests =
    catalog?.interests.filter((interest) => input.interest_ids.includes(interest.interest_id)) ??
    [];
  return (
    <details
      className="trip-outline"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span className="eyebrow">Trip outline</span>
        <span className="outline-title">{city?.city_name ?? 'Your trip outline'}</span>
        <span className="outline-compact">
          {days ? `${days} ${days === 1 ? 'day' : 'days'}` : 'Dates to choose'} ·{' '}
          {budget?.total ?? 'Budget to set'}
        </span>
        <span className="outline-toggle" aria-hidden="true">
          {expanded ? '−' : '+'}
        </span>
      </summary>
      <div className="outline-body">
        {city && destinationMedia[city.destination_id] ? (
          <img
            className="outline-photo"
            src={destinationPhoto(city.destination_id)}
            alt={city.city_name}
            width="960"
            height="653"
          />
        ) : null}
        <dl>
          <div>
            <dt>Destination</dt>
            <dd data-testid="outline-city">
              {city ? cityLabel(city) : input.destination_text || 'Write a destination'}
            </dd>
          </div>
          <div>
            <dt>Travel dates</dt>
            <dd data-testid="outline-dates">
              {days ? (
                <>
                  {dateLabel(input.start_date)}
                  <br />
                  {dateLabel(input.end_date)}
                  <small>
                    {days} {days === 1 ? 'day' : 'days'}
                  </small>
                </>
              ) : input.start_date && input.end_date ? (
                'Check your dates'
              ) : (
                'Choose your dates'
              )}
            </dd>
          </div>
          <div>
            <dt>Total budget</dt>
            <dd data-testid="outline-budget">
              {budget?.total ?? (input.budget_amount ? 'Check your amount' : 'Set your budget')}
              {budget?.daily ? <small>About {budget.daily} per day</small> : null}
            </dd>
          </div>
          <div>
            <dt>Your interests</dt>
            <dd>
              {input.interests_text ? (
                <p>{input.interests_text}</p>
              ) : interests.length ? (
                <ul className="outline-interests">
                  {interests.map((interest) => (
                    <li key={interest.interest_id}>{interest.name}</li>
                  ))}
                </ul>
              ) : (
                'Choose what you enjoy'
              )}
            </dd>
          </div>
        </dl>
        <p className="outline-guide">
          The daily amount is a rounded spending guide, not a price estimate. Flights and
          accommodation are separate.
        </p>
        <p className="outline-draft-note">
          Unsaved changes stay in this tab. Save the itinerary to add it to your account.
        </p>
      </div>
    </details>
  );
}
