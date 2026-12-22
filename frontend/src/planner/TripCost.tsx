import { Link } from 'react-router-dom';
import { allActivities, cents, estimate, type Plan } from './model';
import { Glyph } from '../components/Icon';
import { useGettingThere, type Option } from './GettingThere';
import { useHotelPicks } from './hotel-picks';
import { tripCities } from './cities';
import { nights } from './hotels';

// A malformed amount from a provider is left out, never shown.
const safe = (value: string | number) => {
  try {
    return cents(String(value));
  } catch {
    return null;
  }
};
const cheapest = (options: Option[] | undefined) =>
  options?.find((o) => o.mode === 'flight')?.fares?.offers[0];

/**
 * The whole trip's price and its parts: the cheapest real fare found, the hotel's real price for
 * the nights, and the plan's activities and meals. A part not known yet is null, never guessed,
 * and left out of the total. Shared by the banner and the downloaded trip document.
 */
export function useTripCost(plan: Plan) {
  const currency = plan.details.currency_code;
  const count = nights(plan.details.start_date, plan.details.end_date);
  const single = tripCities(plan).length < 2;
  const { route, origin } = useGettingThere(plan);
  const { picks } = useHotelPicks(plan, count > 0 && single);
  const activities = estimate(allActivities(plan));

  // Fares come per person, in the trip's currency when it is USD.
  const there = cheapest(route?.options);
  const home = cheapest(route?.home?.options);
  const out = there && there.currency === currency ? safe(there.price) : null;
  const back = home && home.currency === currency ? (safe(home.price) ?? 0) : 0;
  const fare = out !== null ? out + back : null;
  const hotelPrice = picks?.stay_price ?? picks?.picks[0]?.price ?? null;
  const hotel =
    count > 0 && single && hotelPrice && hotelPrice.currency === currency
      ? safe(hotelPrice.total)
      : null;
  return {
    currency,
    nights: count,
    origin,
    there: there ?? null,
    home: home ?? null,
    roundTrip: Boolean(route?.options.find((o) => o.mode === 'flight')?.fares?.round_trip),
    fareLink: route?.options.find((o) => o.mode === 'flight')?.fares?.link ?? '',
    fare,
    hotel,
    hotelPrice: hotel !== null ? hotelPrice : null,
    hotelChosen: Boolean(picks?.stay_price),
    activities,
    total: activities.known + (fare ?? 0) + (hotel ?? 0),
    complete: fare !== null && (hotel !== null || count === 0 || !single),
  };
}
export type TripCostParts = ReturnType<typeof useTripCost>;

/** The total in the banner, then a tile per part with its icon. */
export function TripCost({ plan, over = 0 }: { plan: Plan; over?: number }) {
  const { currency, nights: count, fare, hotel, activities, total, complete } = useTripCost(plan);
  const whole = (value: number) => `${currency} ${Math.round(value / 100).toLocaleString('en-US')}`;

  return (
    <div className="trip-cost" aria-label="Trip cost">
      <div className="cost-total">
        <strong>{whole(total)}</strong>
        <span>{complete ? 'whole trip, 1 traveller' : 'so far, 1 traveller'}</span>
      </div>
      <ul className="cost-tiles">
        <li>
          <Link to="/flights" className="cost-tile">
            <Glyph name="plane" />
            <span>Flights</span>
            <strong>{fare !== null ? whole(fare) : 'Add'}</strong>
          </Link>
        </li>
        {count > 0 ? (
          <li>
            <Link to="/hotels" className="cost-tile">
              <Glyph name="bed" />
              <span>Hotel</span>
              <strong>{hotel !== null ? whole(hotel) : 'Add'}</strong>
            </Link>
          </li>
        ) : null}
        <li>
          <Link to="/budget" className="cost-tile" data-over={over > 0 || undefined}>
            <Glyph name="meal" />
            <span>{over > 0 ? `${whole(over)} over budget` : 'Activities & food'}</span>
            <strong data-testid="itinerary-total">
              {activities.unknown && !activities.known ? 'To confirm' : whole(activities.known)}
            </strong>
          </Link>
        </li>
      </ul>
    </div>
  );
}
