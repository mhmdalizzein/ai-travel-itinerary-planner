export function TravelIcon({
  name,
}: {
  name: 'map' | 'calendar' | 'saved' | 'help' | 'person' | 'search' | 'trash';
}) {
  const paths = {
    map: 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5ZM9 3v16M15 5v16',
    calendar:
      'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 11h18M8 15h2M14 15h2',
    saved: 'M6 3h12v18l-6-4-6 4V3Z',
    help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9 8a3 3 0 0 1 6 1c0 2-3 2-3 5M12 17v.1',
    person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 21v-3a7 7 0 0 1 14 0v3',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  };
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const GLYPHS = {
  plane:
    'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z',
  train:
    'M7 3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM4 11h16M8.5 14.5h.01M15.5 14.5h.01M8 18l-2 3M16 18l2 3',
  car: 'M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11M3 17v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4M3 17h18M7 17v2M17 17v2M7 14h.01M17 14h.01',
  meal: 'M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2 1-3 4-3 7v3h3',
  bed: 'M3 6v14M3 16h18v4M21 16v-4a3 3 0 0 0-3-3h-7v7M7 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  cup: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
  lock: 'M6 11h12v10H6V11ZM8 11V7a4 4 0 0 1 8 0v4',
  up: 'M7 10v11H4V10h3Zm0 0 4-7a2 2 0 0 1 3.2 2.1L13 10h6a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 21H7',
  check: 'm5 12 5 5 9-10',
};

/** Small line icons that sit inside text (in place of emoji). */
export function Glyph({ name, flip }: { name: keyof typeof GLYPHS | 'down'; flip?: boolean }) {
  const down = name === 'down';
  return (
    <svg
      className="glyph"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={down || flip ? { transform: 'rotate(180deg)' } : undefined}
    >
      <path d={GLYPHS[down ? 'up' : name]} />
    </svg>
  );
}
