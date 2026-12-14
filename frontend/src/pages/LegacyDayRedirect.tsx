import { Navigate, useParams, useLocation } from 'react-router-dom';
export function LegacyDayRedirect({ chat = false }: { chat?: boolean }) {
  const { dayNumber } = useParams();
  const { hash } = useLocation();
  const n = Number(dayNumber);
  return (
    <Navigate
      replace
      to={`/itinerary?day=${Number.isInteger(n) && n > 0 ? n : 1}#${chat ? 'trip-chat' : hash === '#day-locations' ? 'preview-map' : 'trip-preview'}`}
    />
  );
}
