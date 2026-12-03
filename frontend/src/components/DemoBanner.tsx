import { isDemo } from '../config';
export function DemoBanner() {
  if (!isDemo) return null;
  return (
    <div className="demo-banner">
      <span>FRONTEND PREVIEW</span>
      <p>Sample travel data · No live AI, bookings, or real account authentication.</p>
    </div>
  );
}
