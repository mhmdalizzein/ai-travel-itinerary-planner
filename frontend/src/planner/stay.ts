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

/** "Hotel Artemide, 22, Via Nazionale" -> "Hotel Artemide" for compact rows. */
export function stayName(stay: Stay) {
  return stay.label.split(',')[0].trim() || stay.label;
}
