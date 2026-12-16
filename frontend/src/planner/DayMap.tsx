import { Component, lazy, Suspense, type ReactNode } from 'react';
import { googleWalkingRoutes } from './google-maps';
import type { Stay } from './curated';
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
        <p>Your schedule and directions still work.</p>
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
  selected,
  onSelect,
  unavailable = false,
  stay,
}: {
  activities: Activity[];
  city: string;
  selected: string | null;
  onSelect: (id: string) => void;
  unavailable?: boolean;
  stay?: Stay;
}) {
  const routes = googleWalkingRoutes(activities, stay);
  const mapped = activities.filter((a) => coordinates(a.place));
  return (
    <section className="day-map" aria-labelledby="day-map-title">
      <div className="map-panel-title">
        <h3 id="day-map-title">Map</h3>
        {mapped.length < activities.length && mapped.length ? (
          <small className="map-count">
            {mapped.length} of {activities.length} stops pinned
          </small>
        ) : null}
      </div>
      {unavailable ? (
        <div className="map-fallback" role="status">
          <h3>The map isn’t available just now.</h3>
          <p>Your schedule is still available.</p>
        </div>
      ) : mapped.length ? (
        <MapBoundary>
          <Suspense
            fallback={
              <p className="map-loading" role="status">
                Loading map…
              </p>
            }
          >
            <MapCanvas
              activities={activities}
              selected={selected}
              onSelect={onSelect}
              stay={stay}
            />
          </Suspense>
        </MapBoundary>
      ) : (
        <p className="map-intro">No places with a map location on this day yet.</p>
      )}
      {activities.length ? (
        <ol className="map-stop-list">
          {activities.map((activity, index) => (
            <li key={activity.activity_id}>
              <button
                type="button"
                aria-label={`Show ${activity.title} on the schedule`}
                aria-pressed={selected === activity.activity_id}
                onClick={() => onSelect(activity.activity_id)}
              >
                <span className="location-number">{index + 1}</span>
                <span>{activity.place?.name ?? activity.title}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="google-route-actions">
        {routes.map((route, index) => (
          <a
            className="button"
            key={route.href}
            href={route.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {routes.length === 1
              ? 'Walking route in Google Maps'
              : stay
                ? `Walking route: ${route.first ? `stop ${route.first}` : 'your stay'} to ${route.last ? `stop ${route.last}` : 'your stay'} (part ${index + 1})`
                : `Walking route: stops ${route.first}–${route.last} (part ${index + 1})`}{' '}
            ↗
          </a>
        ))}
        {mapped.length === 1 && !stay ? <p>Directions need at least two pinned stops.</p> : null}
      </div>
      {mapped.length > 0 ? (
        <div className="map-footnote">
          Map ©{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenStreetMap
          </a>{' '}
          contributors · line shows stop order
        </div>
      ) : null}
    </section>
  );
}
