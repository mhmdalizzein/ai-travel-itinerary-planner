import type { Activity } from './model';

export function DayMap({
  activities,
  selected,
  onSelect,
  unavailable = false,
}: {
  activities: Activity[];
  selected: string | null;
  onSelect: (id: string) => void;
  unavailable?: boolean;
}) {
  const mapped = activities.filter((activity) => activity.place);
  if (unavailable)
    return (
      <div className="map-fallback" role="status">
        <h3>The map isn’t available just now.</h3>
        <p>Your schedule and activity details are still available.</p>
      </div>
    );
  if (!mapped.length)
    return (
      <div className="map-fallback">
        <h3>No locations added yet.</h3>
        <p>Custom activities stay in the schedule while their locations are unknown.</p>
      </div>
    );
  const latitudes = mapped.map((activity) => activity.place!.latitude),
    longitudes = mapped.map((activity) => activity.place!.longitude);
  const minLat = Math.min(...latitudes),
    maxLat = Math.max(...latitudes),
    minLng = Math.min(...longitudes),
    maxLng = Math.max(...longitudes);
  const points = mapped.map((activity) => ({
    activity,
    x:
      60 +
      (maxLng === minLng ? 0.5 : (activity.place!.longitude - minLng) / (maxLng - minLng)) * 280,
    y:
      50 +
      (maxLat === minLat ? 0.5 : (maxLat - activity.place!.latitude) / (maxLat - minLat)) * 200,
  }));
  return (
    <div className="day-map">
      <div className="map-drawing">
        <svg viewBox="0 0 400 300" fill="none" aria-hidden="true">
          <rect width="400" height="300" fill="#edf0e7" />
          <path
            d="M-20 260C70 130 170 290 230 150S370 80 430-30"
            stroke="#d3ded9"
            strokeWidth="33"
          />
          <g stroke="#d0d8c6">
            <path d="M0 50h400M0 100h400M0 150h400M0 200h400M0 250h400M50 0v300M100 0v300M150 0v300M200 0v300M250 0v300M300 0v300M350 0v300" />
          </g>
          <polyline
            points={points.map((point) => `${point.x},${point.y}`).join(' ')}
            stroke="#627b52"
            strokeWidth="2"
            strokeDasharray="5 5"
          />
        </svg>
        {points.map(({ activity, x, y }) => (
          <button
            key={activity.activity_id}
            type="button"
            className={`map-pin ${selected === activity.activity_id ? 'selected' : ''}`}
            style={{ left: `${x / 4}%`, top: `${y / 3}%` }}
            aria-label={`Show ${activity.title} on the schedule`}
            aria-pressed={selected === activity.activity_id}
            onClick={() => onSelect(activity.activity_id)}
          >
            {activities.findIndex((item) => item.activity_id === activity.activity_id) + 1}
          </button>
        ))}
      </div>
      <div className="map-caption">
        <strong>Day map sketch</strong>
        <p>Illustrative positions · Not a live map or navigation route</p>
      </div>
      <p className="unmapped-note">
        {activities.length - mapped.length
          ? `${activities.length - mapped.length} ${activities.length - mapped.length === 1 ? 'stop has' : 'stops have'} no location yet.`
          : 'Numbered markers match the stops in your schedule.'}
      </p>
    </div>
  );
}
