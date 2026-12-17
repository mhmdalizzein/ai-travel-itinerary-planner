/** OpenStreetMap opening_hours for the common simple forms (same rules as the planner's
 * ai_service/hours.py). Anything unclear is unknown (null), never "closed". */
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const DAY_LIST = `${DAY}(?:-${DAY})?(?:,${DAY}(?:-${DAY})?)*`;
const TIME = '(?:[01]?\\d|2[0-4]):[0-5]\\d';
const SPAN = `${TIME}-${TIME}\\+?`;
const RULE = new RegExp(`^(?:(${DAY_LIST})\\s+)?(${SPAN}(?:\\s*,\\s*${SPAN})*|off|closed)$`);

const minute = (t: string) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);

function days(text?: string) {
  if (!text) return [0, 1, 2, 3, 4, 5, 6];
  const found = new Set<number>();
  for (const part of text.split(',')) {
    const [a, b = a] = part.split('-');
    let i = DAYS.indexOf(a);
    const j = DAYS.indexOf(b);
    found.add(i);
    while (i !== j) {
      i = (i + 1) % 7;
      found.add(i);
    }
  }
  return [...found];
}

/** Weekday (0 = Monday) to open spans in minutes; null when not understood. */
export function weekly(spec: string): Map<number, [number, number][]> | null {
  const text = spec.trim();
  if (!text || text.length > 200) return null;
  if (text === '24/7') return new Map(DAYS.map((_, d) => [d, [[0, 1440]]]));
  const week = new Map<number, [number, number][]>();
  for (const raw of text.split(';')) {
    const rule = raw.trim();
    if (!rule) continue;
    const match = RULE.exec(rule);
    if (!match) return null;
    const spans: [number, number][] =
      match[2] === 'off' || match[2] === 'closed'
        ? []
        : match[2].split(/\s*,\s*/).map((span) => {
            const [start, end] = span.replace('+', '').split('-');
            const a = minute(start);
            const b = minute(end);
            return [a, b > a ? b : b + 1440];
          });
    for (const d of days(match[1])) week.set(d, spans);
  }
  return week.size ? week : null;
}

/** true: listed as open for the whole visit; false: listed as closed for part of it. */
export function openDuring(spec: string, date: string, start: number, end: number) {
  const week = weekly(spec);
  if (!week) return null;
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const spans = [
    ...(week.get(weekday) ?? []),
    ...(week.get((weekday + 6) % 7) ?? [])
      .filter(([, b]) => b > 1440)
      .map(([a, b]) => [a - 1440, b - 1440] as [number, number]),
  ];
  return spans.some(([a, b]) => a <= start && end <= b);
}

/** The hours the planner found for a stop, from its notes. */
export function listedHours(notes: string) {
  return (
    notes.match(/OpenStreetMap lists the hours as (.+?); confirm before you go\./)?.[1] ?? null
  );
}
