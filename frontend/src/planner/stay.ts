import type { Stay } from './curated';

type Point = { latitude: number; longitude: number };

/** Same street-distance estimate as the planning service: 1.35 x straight line at 4.2 km/h. */
export function walkMinutes(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  const km = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
  return Math.max(5, Math.ceil(((km * 1.35) / 4.2) * 60));
}

const LONG_WALK = 35;

/** Same rule as the planning service: past a 35-minute walk, a rough bus, train or taxi estimate. */
export function stayLeg(a: Point, b: Point) {
  const walk = walkMinutes(a, b);
  if (walk <= LONG_WALK) return { minutes: walk, transit: false };
  const km = ((walk / 60) * 4.2) / 1.35;
  const minutes = Math.max(LONG_WALK, Math.ceil((12 + ((km * 1.3) / 18) * 60) / 5) * 5);
  return { minutes, transit: true };
}

/** "Hotel Artemide, 22, Via Nazionale" -> "Hotel Artemide" for compact rows. */
export function stayName(stay: Stay) {
  return stay.label.split(',')[0].trim() || stay.label;
}
