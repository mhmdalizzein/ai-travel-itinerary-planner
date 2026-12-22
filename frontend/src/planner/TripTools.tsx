import { useEffect, useState } from 'react';
import type { Plan } from './model';
import { planText } from './model';
import { planCalendar } from './calendar';
import { downloadFile } from './download';
import { planDocument } from './trip-document';
import { useTripCost } from './TripCost';
import { useAuth } from '../auth';
import { dropOffline, keepOffline, offlineCopy, refreshOffline } from './offline';

const icons = {
  calendar:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 11h18',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  offline: 'M12 3v10M8 9l4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M7 17h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};

function ToolIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}

function fileName(plan: Plan, extension: string) {
  const slug =
    plan.details.destination.city_name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip';
  return `${slug}-itinerary.${extension}`;
}

/** Ways to take the itinerary elsewhere: calendar, paper/PDF, another app, or a text file. */
export function TripTools({ plan, linkable = false }: { plan: Plan; linkable?: boolean }) {
  const { post, user } = useAuth();
  const cost = useTripCost(plan);
  const [status, setStatus] = useState('');
  const [kept, setKept] = useState(() => offlineCopy()?.plan.id === plan.id);
  useEffect(() => {
    const sync = () => setKept(offlineCopy()?.plan.id === plan.id);
    sync();
    window.addEventListener('offline-copy', sync);
    return () => window.removeEventListener('offline-copy', sync);
  }, [plan.id]);
  // Changes to a kept trip update the copy on this device.
  useEffect(() => {
    if (user) refreshOffline(plan, user.user_id);
  }, [plan, user]);
  function toggleOffline() {
    if (!user) return;
    if (kept) {
      dropOffline();
      setStatus('The copy on this device was removed.');
      return;
    }
    const replaced = offlineCopy();
    if (!keepOffline(plan, user.user_id)) {
      setStatus('This browser has no room to keep a copy. Use Download instead.');
      return;
    }
    setStatus(
      `${replaced && replaced.plan.id !== plan.id ? `This trip replaces “${replaced.plan.title}” on this device. ` : ''}This trip now opens here without a connection, until you remove it or sign out. Anyone using this device could see it.`,
    );
  }
  const [linked, setLinked] = useState(false);
  async function shareLink() {
    try {
      const { path } = await post<{ path: string }>('/trips/share', { trip_id: plan.id });
      const url = `${location.origin}${path}`;
      setLinked(true);
      try {
        await navigator.clipboard.writeText(url);
        setStatus(`Link copied: anyone with it can view this trip, but not change it.`);
      } catch {
        setStatus(`Share this link: ${url}`);
      }
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : 'The link could not be created. Try again.',
      );
    }
  }
  async function stopSharing() {
    try {
      const { message } = await post<{ message: string }>('/trips/unshare', { trip_id: plan.id });
      setLinked(false);
      setStatus(message);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The link could not be turned off.');
    }
  }
  const stops = plan.days.reduce((sum, day) => sum + day.activities.length, 0);
  async function share() {
    const text = planText(plan);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: plan.title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setStatus('Itinerary copied. Paste it into a message or note.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus('Copying isn’t available in this browser. Use Download instead.');
    }
  }
  return (
    <div className="trip-tools-wrap">
      <div className="trip-tools" role="group" aria-label="Itinerary tools">
        <button
          type="button"
          className="tool-button"
          disabled={!stops}
          onClick={() => {
            downloadFile(fileName(plan, 'ics'), planCalendar(plan), 'text/calendar;charset=utf-8');
            setStatus('Calendar file downloaded. Open it to add every stop to your calendar.');
          }}
        >
          <ToolIcon name="calendar" /> Add to calendar
        </button>
        <button type="button" className="tool-button" onClick={() => void share()}>
          <ToolIcon name="share" /> Share
        </button>
        <button
          type="button"
          className="tool-button"
          aria-label="Download itinerary"
          onClick={() => {
            downloadFile(
              fileName(plan, 'html'),
              planDocument(plan, cost),
              'text/html;charset=utf-8',
            );
            setStatus('Trip saved as a page. Open it in any browser, even offline, or print it.');
          }}
        >
          <ToolIcon name="download" /> Download
        </button>
        {user ? (
          <button
            type="button"
            className="tool-button"
            aria-pressed={kept}
            disabled={!stops}
            onClick={toggleOffline}
          >
            <ToolIcon name="offline" /> {kept ? 'Kept offline' : 'Keep offline'}
          </button>
        ) : null}
        {linkable ? (
          <button type="button" className="tool-button" onClick={() => void shareLink()}>
            <ToolIcon name="link" /> Copy share link
          </button>
        ) : null}
      </div>
      {status ? (
        <p className="tool-status" role="status">
          {status}
          {linked ? (
            <>
              {' '}
              <button type="button" className="text-button" onClick={() => void stopSharing()}>
                Turn off link
              </button>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
