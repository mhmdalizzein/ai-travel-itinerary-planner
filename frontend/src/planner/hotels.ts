import type { Plan } from './model';
import { coordinates } from './model';

export type StayArea = { latitude: number; longitude: number; nearest: string; stops: number };

/** The middle of the trip's mapped stops, and the stop closest to it, for a sensible base. */
export function bestArea(plan: Plan): StayArea | null {
  const places = plan.days.flatMap((day) => day.activities.map((a) => a.place)).filter(coordinates);
  if (!places.length) return null;
  const latitude = places.reduce((sum, p) => sum + p.latitude, 0) / places.length;
  const longitude = places.reduce((sum, p) => sum + p.longitude, 0) / places.length;
  const nearest = places.reduce((best, p) =>
    (p.latitude - latitude) ** 2 + (p.longitude - longitude) ** 2 <
    (best.latitude - latitude) ** 2 + (best.longitude - longitude) ** 2
      ? p
      : best,
  );
  return { latitude, longitude, nearest: nearest.name, stops: places.length };
}

export function nights(start: string, end: string) {
  return Math.max(
    0,
    Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000),
  );
}

/** Hotel searches on real sites, prefilled with the city, dates and guests. */
export function hotelLinks(plan: Plan, guests: number, area: StayArea | null) {
  const { start_date: checkin, end_date: checkout, destination } = plan.details;
  const place = [destination.city_name, destination.country_name].filter(Boolean).join(', ');
  const booking = new URL('https://www.booking.com/searchresults.html');
  booking.search = new URLSearchParams({
    ss: place,
    checkin,
    checkout,
    group_adults: String(guests),
    no_rooms: '1',
    group_children: '0',
  }).toString();
  const airbnb = new URL(`https://www.airbnb.com/s/${encodeURIComponent(place)}/homes`);
  airbnb.search = new URLSearchParams({ checkin, checkout, adults: String(guests) }).toString();
  const google = new URL('https://www.google.com/travel/search');
  google.search = new URLSearchParams({
    q: `Hotels in ${place} from ${checkin} to ${checkout} for ${guests} ${guests === 1 ? 'adult' : 'adults'}`,
  }).toString();
  const nearby = area
    ? `https://www.google.com/maps/search/hotels/@${area.latitude.toFixed(5)},${area.longitude.toFixed(5)},15z`
    : null;
  return { booking: booking.href, airbnb: airbnb.href, google: google.href, nearby };
}
