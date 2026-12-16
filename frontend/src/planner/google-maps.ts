import { coordinates, type Activity } from './model';
import type { Stay } from './curated';

function point(place: Activity['place']) {
  return coordinates(place) ? `${place.latitude},${place.longitude}` : null;
}

export function googlePlaceUrl(place: Activity['place'], city: string) {
  if (!place) return null;
  const query = point(place) ?? `${place.name}, ${city}`;
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`;
}

export function googleWalkingRoutes(activities: Activity[], stay?: Stay) {
  const stops = activities.flatMap((activity, index) => {
    const location = point(activity.place);
    return location ? [{ location, number: index + 1 }] : [];
  });
  // With a place to stay, the day's route leaves from it and returns to it (number 0).
  const home = stay ? { location: `${stay.latitude},${stay.longitude}`, number: 0 } : null;
  const pinned = home && stops.length ? [home, ...stops, home] : stops;
  const routes: { href: string; first: number; last: number }[] = [];
  // Three intermediate waypoints are supported by mobile browsers. Overlap the
  // final stop so longer days are split without omitting or reordering a leg.
  for (let start = 0; start < pinned.length - 1; start += 4) {
    const group = pinned.slice(start, start + 5);
    const params = new URLSearchParams({
      api: '1',
      travelmode: 'walking',
      origin: group[0].location,
      destination: group.at(-1)!.location,
    });
    if (group.length > 2)
      params.set(
        'waypoints',
        group
          .slice(1, -1)
          .map((p) => p.location)
          .join('|'),
      );
    routes.push({
      href: `https://www.google.com/maps/dir/?${params}`,
      first: group[0].number,
      last: group.at(-1)!.number,
    });
  }
  return routes;
}
