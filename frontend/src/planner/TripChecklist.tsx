import { Link } from 'react-router-dom';
import { Glyph } from '../components/Icon';
import type { Plan } from './model';
import { tripCities } from './cities';
import { stayName } from './stay';
import { nights } from './hotels';
import { hotelPriceText, useHotelPicks } from './hotel-picks';

/** The parts of a trip outside the daily plan: getting there and somewhere to sleep. */
export function TripChecklist({ plan }: { plan: Plan }) {
  const stay = plan.planning?.preferences.stay;
  const count = nights(plan.details.start_date, plan.details.end_date);
  const city = plan.details.destination.city_name;
  // Also for a chosen hotel: its real price for these nights comes with the picks.
  const { picks } = useHotelPicks(plan, count > 0);
  const top = picks?.picks[0];
  return (
    <section className="trip-checklist" aria-label="Before you go">
      <Link className="checklist-item" to="/flights">
        <span className="checklist-icon" aria-hidden="true">
          <Glyph name="plane" />
        </span>
        <span>
          <strong>Flights</strong>
          <small>Compare current prices to {city}</small>
        </span>
      </Link>
      <Link className="checklist-item" to="/hotels" data-done={stay ? 'true' : undefined}>
        <span className="checklist-icon" aria-hidden="true">
          <Glyph name={stay ? 'check' : 'bed'} />
        </span>
        <span>
          <strong>{stay ? stayName(stay) : 'Place to stay'}</strong>
          <small>
            {stay
              ? tripCities(plan).length > 1
                ? `In ${plan.details.destination.city_name}; ${tripCities(plan)
                    .slice(1)
                    .map((c) => (c.stay ? `${stayName(c.stay)} in ${c.destination.city_name}` : ''))
                    .filter(Boolean)
                    .join(', ')}`
                : picks?.stay_price
                  ? `${hotelPriceText(picks.stay_price)} on ${picks.stay_price.source} · each day starts here`
                  : 'Each day starts and ends here'
              : count
                ? top
                  ? `${top.matches ? `${picks!.tier_label} pick` : 'Suggested'}: ${top.name}${top.stars ? ` ${'★'.repeat(top.stars)}` : ''}${top.price ? ` · ${hotelPriceText(top.price)}` : ''}`
                  : `${count} ${count === 1 ? 'night' : 'nights'} · best area and prices`
                : 'Day trip: no night to book'}
          </small>
        </span>
      </Link>
    </section>
  );
}
