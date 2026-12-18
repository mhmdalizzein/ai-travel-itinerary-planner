import { minutes, type Activity, type Plan } from './model';
import { cityOfDay } from './cities';

/** The date and minute of the day in the trip's own time zone. */
export function todayIn(timeZone?: string, at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minute: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export type StopState = 'done' | 'now' | 'next' | 'later';
export type Today =
  | { phase: 'before'; daysToGo: number }
  | { phase: 'after' }
  | {
      phase: 'during';
      dayNumber: number;
      date: string;
      minute: number;
      stops: { activity: Activity; state: StopState }[];
      now: Activity | null;
      next: Activity | null;
      /** When to leave for the next stop: its start, minus the way there, minus 5 minutes. */
      leaveBy: number | null;
    };

/** Where the traveller is in the trip right now. */
export function today(plan: Plan, at = new Date()): Today {
  let now = todayIn(plan.details.destination.timezone_name, at);
  // After a move to a city in another time zone, the clock is that city's.
  const found = plan.days.findIndex((d) => d.day_date === now.date);
  if (found > 0) {
    const zone = cityOfDay(plan, found).destination.timezone_name;
    if (zone && zone !== plan.details.destination.timezone_name) {
      const local = todayIn(zone, at);
      const there = plan.days.findIndex((d) => d.day_date === local.date);
      if (there >= 0 && cityOfDay(plan, there).destination.timezone_name === zone) now = local;
    }
  }
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
  if (now.date < plan.details.start_date)
    return { phase: 'before', daysToGo: day(plan.details.start_date) - day(now.date) };
  if (now.date > plan.details.end_date) return { phase: 'after' };
  const index = plan.days.findIndex((d) => d.day_date === now.date);
  const activities = index >= 0 ? plan.days[index].activities : [];
  const current =
    activities.find(
      (a) => minutes(a.start_time) <= now.minute && now.minute < minutes(a.end_time),
    ) ?? null;
  const next = activities.find((a) => minutes(a.start_time) > now.minute) ?? null;
  return {
    phase: 'during',
    dayNumber: index + 1,
    date: now.date,
    minute: now.minute,
    stops: activities.map((activity) => ({
      activity,
      state:
        activity === current
          ? 'now'
          : activity === next
            ? 'next'
            : minutes(activity.end_time) <= now.minute
              ? 'done'
              : 'later',
    })),
    now: current,
    next,
    leaveBy: next ? minutes(next.start_time) - (next.travel_minutes_before ?? 0) - 5 : null,
  };
}

/** "in 25 min", "in 1 h 10 min", or "now". */
export function countdown(from: number, to: number) {
  const left = to - from;
  if (left <= 0) return 'now';
  const h = Math.floor(left / 60);
  const m = left % 60;
  return `in ${h ? `${h} h${m ? ' ' : ''}` : ''}${m || !h ? `${m} min` : ''}`;
}
