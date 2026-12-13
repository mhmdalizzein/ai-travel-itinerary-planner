import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { googlePlaceUrl, googleWalkingRoutes } from './google-maps';
import type { Activity } from './model';
import { coordinates } from './model';
const MapCanvas = lazy(() => import('./MapCanvas'));
class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="map-fallback">
        <h3>The map couldn’t load.</h3>
        <p>The schedule is still available. Reload this page to try the map again.</p>
        <button className="text-button" onClick={() => location.reload()}>
          Reload page
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export function DayMap({
  activities,
  city,
  selected,
  onSelect,
  unavailable = false,
}: {
  activities: Activity[];
  city: string;
  selected: string | null;
  onSelect: (id: string) => void;
  unavailable?: boolean;
}) {
  const [enabled, setEnabled] = useState(true);
  const routes = googleWalkingRoutes(activities);
  const mapped = activities.filter((a) => coordinates(a.place));
  return (
    <section className="day-map" aria-labelledby="day-map-title">
      <div className="map-panel-title">
        <h3 id="day-map-title">Map & directions</h3>
        {mapped.length > 0 && !unavailable ? (
          <button className="text-button" onClick={() => setEnabled((value) => !value)}>
            {enabled ? 'Hide map' : 'Show map'}
          </button>
        ) : null}
      </div>
      <div className="google-route-actions">
        <p>
          Numbers match your schedule. Open Google Maps for walking directions between pinned stops.
        </p>
        {routes.map((route, index) => (
          <a
            className="button"
            key={route.href}
            href={route.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {routes.length === 1
              ? 'Open walking route in Google Maps'
              : `Google Maps: stops ${route.first}–${route.last} (part ${index + 1})`}{' '}
            ↗
          </a>
        ))}
        {mapped.length < 2 ? (
          <p>
            {mapped.length
              ? 'Add a second pinned stop to get a walking route.'
              : 'Add locations in Edit this day to show pins and walking routes.'}
          </p>
        ) : null}
        {mapped.length < activities.length ? (
          <p>Unpinned stops are not included in directions.</p>
        ) : null}
      </div>
      {unavailable ? (
        <div className="map-fallback" role="status">
          <h3>The map isn’t available just now.</h3>
          <p>Your schedule and activity details are still available.</p>
        </div>
      ) : enabled && mapped.length ? (
        <MapBoundary>
          <Suspense
            fallback={
              <p className="map-loading" role="status">
                Loading map…
              </p>
            }
          >
            <MapCanvas activities={activities} selected={selected} onSelect={onSelect} />
          </Suspense>
        </MapBoundary>
      ) : (
        <p className="map-intro">
          {mapped.length
            ? 'Open the map to see the numbered stops. The connecting line shows their order, not directions.'
            : 'Add a place to each stop. Stops without coordinates remain in your schedule.'}
        </p>
      )}
      {enabled && mapped.length ? (
        <p className="map-preview-note">
          Map preview: OpenStreetMap. The dotted line shows stop order; use Google Maps above for
          directions.
        </p>
      ) : null}
      <ol className="map-stop-list">
        {activities.map((activity, index) => (
          <li key={activity.activity_id}>
            <button
              aria-label={`Show ${activity.title} on the schedule`}
              aria-pressed={selected === activity.activity_id}
              onClick={() => onSelect(activity.activity_id)}
            >
              <span className="location-number">{index + 1}</span>
              <span>
                <strong>{activity.place?.name ?? activity.title}</strong>
                <small>
                  {coordinates(activity.place)
                    ? 'Pinned on the map'
                    : activity.place
                      ? 'No map pin added'
                      : 'Place not added'}
                </small>
              </span>
            </button>
            {activity.place ? (
              <a
                className="map-place-link"
                href={googlePlaceUrl(activity.place, city)!}
                target="_blank"
                rel="noopener noreferrer"
              >
                Google Maps ↗<span className="visually-hidden">: {activity.place.name}</span>
              </a>
            ) : null}
          </li>
        ))}
      </ol>
      {enabled && mapped.length > 0 ? (
        <p className="map-footnote">
          Map data © OpenStreetMap contributors.{' '}
          <a
            href="https://www.openstreetmap.org/fixthemap"
            target="_blank"
            rel="noopener noreferrer"
          >
            Report a map issue
          </a>
        </p>
      ) : null}
    </section>
  );
}
