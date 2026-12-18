import type { Plan } from './model';
import { cityOfDay } from './cities';

function escape(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/[,;]/g, (c) => `\\${c}`);
}

function stamp(date: string, time: string) {
  return `${date.replaceAll('-', '')}T${time.replace(':', '')}00`;
}

/** Lines longer than 75 octets must be folded (RFC 5545 §3.1), never inside a character. */
function fold(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length ? 74 : 75; // continuation lines start with a space
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** Builds an iCalendar file with one event per planned stop, in the destination's local time. */
export function planCalendar(plan: Plan): string {
  // Each day is in its own city's time zone (a trip may cross into another).
  const at = (date: string, time: string) => {
    const index = plan.days.findIndex((d) => d.day_date === date);
    const zone = (index >= 0 ? cityOfDay(plan, index).destination : plan.details.destination)
      .timezone_name;
    return zone ? `;TZID=${zone}:${stamp(date, time)}` : `:${stamp(date, time)}`;
  };
  const now = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
  const events = plan.days.flatMap((day) =>
    day.activities.map((activity) =>
      [
        'BEGIN:VEVENT',
        `UID:${activity.activity_id}-${day.day_date}@itinerary.local`,
        `DTSTAMP:${now}`,
        `DTSTART${at(day.day_date, activity.start_time)}`,
        `DTEND${at(day.day_date, activity.end_time)}`,
        `SUMMARY:${escape(activity.title)}`,
        ...(activity.place ? [`LOCATION:${escape(activity.place.name)}`] : []),
        ...(activity.place?.latitude != null && activity.place.longitude != null
          ? [`GEO:${activity.place.latitude};${activity.place.longitude}`]
          : []),
        `DESCRIPTION:${escape(`${plan.title} · ${day.day_title}`)}`,
        'END:VEVENT',
      ].join('\r\n'),
    ),
  );
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Itinerary//Travel planner//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escape(plan.title)}`,
    ...events,
    'END:VCALENDAR',
    '',
  ]
    .flatMap((block) => block.split('\r\n'))
    .map(fold)
    .join('\r\n');
}
