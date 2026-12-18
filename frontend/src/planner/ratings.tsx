import { useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Icon';
import { useAuth } from '../auth';
import { request } from '../api';

type Rating = { rating: 1 | -1; reason: string };

/** The signed-in traveller's ratings for a saved trip's stops, keyed by activity id. */
export function useStopRatings(tripId: string, enabled: boolean) {
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [error, setError] = useState('');
  // Clicks made before the saved ratings arrive must win over the late response.
  const local = useRef<Record<string, 1 | -1 | 0>>({});
  useEffect(() => {
    setRatings({});
    local.current = {};
    if (!enabled) return;
    const abort = new AbortController();
    request<{ ratings: Record<string, Rating> }>(
      `/ratings?${new URLSearchParams({ trip_id: tripId })}`,
      { signal: abort.signal },
    )
      .then((result) => {
        if (abort.signal.aborted || !result || typeof result.ratings !== 'object') return;
        const merged = { ...result.ratings };
        for (const [id, value] of Object.entries(local.current)) {
          if (value === 0) delete merged[id];
          else merged[id] = { rating: value, reason: merged[id]?.reason ?? '' };
        }
        setRatings(merged);
      })
      .catch(() => {
        /* Ratings are optional; the itinerary works without them. */
      });
    return () => abort.abort();
  }, [tripId, enabled]);

  async function rate(activityId: string, rating: 1 | -1 | 0) {
    const before = ratings;
    const previous = local.current[activityId];
    local.current[activityId] = rating;
    setError('');
    setRatings((current) => {
      const next = { ...current };
      if (rating === 0) delete next[activityId];
      else next[activityId] = { rating, reason: current[activityId]?.reason ?? '' };
      return next;
    });
    try {
      await send.current('/ratings/set', { trip_id: tripId, activity_id: activityId, rating });
    } catch (e) {
      setRatings(before);
      if (previous === undefined) delete local.current[activityId];
      else local.current[activityId] = previous;
      setError(e instanceof Error ? e.message : 'The rating could not be saved.');
    }
  }
  return { ratings, rate, error };
}

/** "Good fit" / "Not for me" for one stop. Pressing the chosen one again clears it. */
export function StopRating({
  title,
  value,
  onRate,
}: {
  title: string;
  value: 1 | -1 | undefined;
  onRate: (rating: 1 | -1 | 0) => void;
}) {
  return (
    <div className="stop-rating" role="group" aria-label={`Rate ${title}`}>
      <button
        type="button"
        aria-pressed={value === 1}
        onClick={() => onRate(value === 1 ? 0 : 1)}
        title="Good fit for me"
      >
        <Glyph name="up" /> Good fit
      </button>
      <button
        type="button"
        aria-pressed={value === -1}
        onClick={() => onRate(value === -1 ? 0 : -1)}
        title="Not for me"
      >
        <Glyph name="down" /> Not for me
      </button>
    </div>
  );
}
