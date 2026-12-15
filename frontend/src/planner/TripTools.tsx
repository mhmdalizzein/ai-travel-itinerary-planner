import { useState } from 'react';
import type { Plan } from './model';
import { planText } from './model';
import { planCalendar } from './calendar';
import { downloadFile } from './download';

const icons = {
  calendar:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 11h18',
  print:
    'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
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
export function TripTools({ plan }: { plan: Plan }) {
  const [status, setStatus] = useState('');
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
        <button type="button" className="tool-button" onClick={() => window.print()}>
          <ToolIcon name="print" /> Print or PDF
        </button>
        <button type="button" className="tool-button" onClick={() => void share()}>
          <ToolIcon name="share" /> Share
        </button>
        <button
          type="button"
          className="tool-button"
          aria-label="Download itinerary"
          onClick={() => downloadFile(fileName(plan, 'txt'), planText(plan))}
        >
          <ToolIcon name="download" /> Download
        </button>
      </div>
      {status ? (
        <p className="tool-status" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
