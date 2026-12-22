import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Activity } from './model';
import { coordinates } from './model';
import type { Stay } from './curated';

type Located = Activity & { place: { name: string; latitude: number; longitude: number } };
export default function MapCanvas({
  activities,
  selected,
  onSelect,
  stay,
}: {
  stay?: Stay;
  activities: Activity[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, { marker: L.Marker; number: string }>());
  const select = useRef(onSelect);
  select.current = onSelect;
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const located = activities.filter((activity): activity is Located => coordinates(activity.place));
  const signature = JSON.stringify([
    located.map((a) => [a.activity_id, a.title, a.place]),
    stay ? [stay.latitude, stay.longitude, stay.label] : null,
  ]);
  useEffect(() => {
    if (!element.current || !located.length) return;
    let stopped = false,
      loaded = 0,
      failures = 0;
    setStatus('loading');
    const instance = L.map(element.current, {
      scrollWheelZoom: false,
      minZoom: 2,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: true,
    });
    map.current = instance;
    instance.attributionControl.setPrefix(false);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    });
    tiles.on('tileload', () => {
      if (!stopped) {
        loaded++;
        setStatus('ready');
      }
    });
    tiles.on('tileerror', () => {
      if (!stopped && ++failures >= 3 && !loaded) setStatus('failed');
    });
    tiles.on('load', () => {
      if (!stopped && !loaded && failures) setStatus('failed');
    });
    tiles.addTo(instance);
    const line: L.LatLngExpression[] = [];
    located.forEach((activity) => {
      const at = activities.findIndex((a) => a.activity_id === activity.activity_id);
      const number = activities[at].activity_id.startsWith('frame-')
        ? ''
        : String(
            activities.slice(0, at + 1).filter((a) => !a.activity_id.startsWith('frame-')).length,
          );
      const point: L.LatLngTuple = [activity.place.latitude, activity.place.longitude];
      line.push(point);
      const marker = L.marker(point, {
        keyboard: false,
        title: activity.title,
        icon: L.divIcon({
          className: `trip-marker${number ? '' : ' frame'}`,
          html: number,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      });
      const label = document.createElement('span');
      label.textContent = activity.place.name;
      marker
        .bindTooltip(label)
        .on('click', () => select.current(activity.activity_id))
        .addTo(instance);
      markers.current.set(activity.activity_id, { marker, number });
    });
    if (stay) {
      // The day leaves from and returns to the place the traveller is staying.
      const home: L.LatLngTuple = [stay.latitude, stay.longitude];
      line.unshift(home);
      line.push(home);
      const label = document.createElement('span');
      label.textContent = `Your stay: ${stay.label}`;
      L.marker(home, {
        keyboard: false,
        title: `Your stay: ${stay.label}`,
        icon: L.divIcon({
          className: 'trip-marker stay-marker',
          html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" fill="currentColor"/></svg>',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
      })
        .bindTooltip(label)
        .addTo(instance);
    }
    if (line.length > 1)
      L.polyline(line, {
        // Soft black, solid: the route through the stops in the order of the timeline.
        color: '#2b2826',
        weight: 4,
        opacity: 0.85,
        lineCap: 'round',
        interactive: false,
      }).addTo(instance);
    instance.fitBounds(L.latLngBounds(line), { padding: [38, 38], maxZoom: 15, animate: false });
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(element.current);
    const timeout = setTimeout(() => {
      if (!stopped && !loaded) setStatus('failed');
    }, 15000);
    return () => {
      stopped = true;
      clearTimeout(timeout);
      observer.disconnect();
      markers.current.clear();
      instance.remove();
      map.current = null;
    };
  }, [signature, attempt]);
  useEffect(() => {
    markers.current.forEach(({ marker, number }, id) => {
      marker.setIcon(
        L.divIcon({
          className: `trip-marker${number ? '' : ' frame'}${id === selected ? ' selected' : ''}`,
          html: number,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      );
      marker.setZIndexOffset(id === selected ? 1000 : 0);
      if (id === selected)
        map.current?.panInside(marker.getLatLng(), {
          padding: [38, 38],
          animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
    });
  }, [selected, signature]);
  return (
    <div className="map-canvas-wrap">
      <div
        ref={element}
        className="map-canvas"
        role="region"
        aria-label="Interactive map of this day’s stops"
      />
      {status === 'loading' ? (
        <p className="map-loading" role="status">
          Loading map…
        </p>
      ) : null}
      {status === 'failed' ? (
        <div className="map-load-error" role="status">
          <h3>The map couldn’t load.</h3>
          <p>Your stops are listed below. Check your connection and try again.</p>
          <button className="button secondary" onClick={() => setAttempt((value) => value + 1)}>
            Retry map
          </button>
        </div>
      ) : null}
    </div>
  );
}
