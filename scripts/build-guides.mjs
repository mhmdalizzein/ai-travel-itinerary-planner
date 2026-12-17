// Build our own ready-made trip guides with the app's real pipeline.
//
// Each guide is planned exactly like a visitor's trip: real places from OpenStreetMap and
// Wikipedia, AI selection (free Gemini), checked walking routes and the server's own
// validation. Nothing is copied from other sites. The results are written to
// frontend/public/guides as static files the Guides pages read.
//
// Usage: start the app (npm run dev), then
//   node scripts/build-guides.mjs            build every guide
//   node scripts/build-guides.mjs rome-3     build only the named guides
// Optional: GUIDE_APP_URL (default http://localhost:5180).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const base = process.env.GUIDE_APP_URL ?? 'http://localhost:5180';
const out = fileURLToPath(new URL('../frontend/public/guides/', import.meta.url));

export const GUIDES = [
  {
    slug: 'rome-3',
    query: 'Rome, Italy',
    photo: 'rome',
    days: 3,
    budget: '300.00',
    currency: 'EUR',
    interests: 'Ancient history, art and local food',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'paris-3',
    query: 'Paris, France',
    photo: 'paris',
    days: 3,
    budget: '330.00',
    currency: 'EUR',
    interests: 'Art museums, architecture and cafés',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'london-2',
    query: 'London, United Kingdom',
    photo: 'london',
    days: 2,
    budget: '260.00',
    currency: 'GBP',
    interests: 'Museums, royal history and markets',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'istanbul-3',
    query: 'Istanbul, Türkiye',
    photo: 'istanbul',
    days: 3,
    budget: '250.00',
    currency: 'EUR',
    interests: 'Ottoman history, mosques, bazaars and food',
    style: 'Relaxed days with two or three main sights and time for tea.',
  },
  {
    slug: 'tokyo-3',
    query: 'Tokyo, Japan',
    photo: 'tokyo',
    days: 3,
    budget: '45000.00',
    currency: 'JPY',
    interests: 'Temples, gardens, neighbourhoods and food',
    style: 'Two or three main sights a day, with time to explore.',
  },
  {
    slug: 'new-york-3',
    query: 'New York, United States',
    photo: 'new-york',
    days: 3,
    budget: '380.00',
    currency: 'USD',
    interests: 'Art, architecture and parks',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'beirut-2',
    query: 'Beirut, Lebanon',
    photo: 'beirut',
    days: 2,
    budget: '200.00',
    currency: 'USD',
    interests: 'History, the seafront and Lebanese food',
    style: 'Relaxed days with two main sights and long lunches.',
  },
];

// Guides use fixed sample dates; "Use this trip" moves them to the traveller's dates.
const START = '2027-04-12';

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

class Session {
  cookies = new Map();
  csrf = '';
  async call(path, body) {
    const headers = { Accept: 'application/json' };
    if (this.cookies.size)
      headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = this.csrf;
    }
    const response = await fetch(`${base}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(`${path}: ${response.status} ${json.error?.message ?? json.error ?? ''}`);
    return json;
  }
  async start() {
    const session = await this.call('/session');
    this.csrf = session.csrf_token;
  }
}

function costTotal(plan) {
  let cents = 0;
  for (const day of plan.days)
    for (const a of day.activities)
      for (const c of a.costs)
        if (c.estimated_amount !== null) cents += Math.round(Number(c.estimated_amount) * 100);
  return (cents / 100).toFixed(2);
}

async function build(session, catalog, spec) {
  const { destination } = await session.call('/destinations/resolve', { query: spec.query });
  const end = addDays(START, spec.days - 1);
  const interests = catalog.interests;
  const payload = {
    kind: 'generate',
    request_id: randomUUID(),
    details: {
      destination_id: destination.destination_id,
      start_date: START,
      end_date: end,
      budget_amount: spec.budget,
      currency_code: spec.currency,
      interest_ids: interests.map((i) => i.interest_id),
    },
    preferences: {
      focus: interests.map((i) => i.name),
      pace: 2,
      start: '09:30',
      walking: 'walk',
      avoid: [],
      exclude: '',
      interests_text: spec.interests,
      day_style: spec.style,
    },
  };
  const { job_id: id } = await session.call('/planning/jobs', payload);
  for (let tries = 0; tries < 200; tries++) {
    const job = await session.call(`/planning/job?id=${id}`);
    if (job.status === 'succeeded') return { destination, plan: job.result.plan };
    if (job.status === 'failed' || job.status === 'cancelled')
      throw new Error(job.error?.message ?? 'The build failed.');
    process.stdout.write(`  ${job.stage ?? job.status}\r`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('The build took too long.');
}

/** The main sights, in order: no meals, cafés, hotel legs or free time. */
export function highlights(plan) {
  return plan.days
    .flatMap((d) => d.activities)
    .filter(
      (a) =>
        a.place &&
        !/^(frame|break)-/.test(a.activity_id) &&
        !/^(lunch|breakfast|dinner) at/i.test(a.title) &&
        !a.costs.some((c) => c.category === 'food'),
    )
    .map((a) => a.title)
    .filter((t, i, all) => all.indexOf(t) === i)
    .slice(0, 4);
}

/** What a guide keeps: the days and places, never anyone's own details. */
export function toGuide(spec, destination, plan, builtAt) {
  const copy = structuredClone(plan);
  copy.id = `guide-${spec.slug}`;
  // Guide dates are only examples, so a "closed on Monday" warning becomes the listed hours.
  for (const day of copy.days)
    for (const a of day.activities)
      a.notes = a.notes.replace(
        /May be closed at this time on \w+: OpenStreetMap lists the hours as (.+?)\. Check before you go\./g,
        'OpenStreetMap lists the hours as $1; confirm before you go.',
      );
  const city = destination.city_name;
  copy.title = `${spec.days} days in ${city}`;
  delete copy.saved_at;
  delete copy.version;
  if (copy.planning) {
    const p = copy.planning.preferences;
    p.origin = '';
    delete p.journey;
    delete p.locks;
  }
  return {
    slug: spec.slug,
    title: copy.title,
    city,
    country: destination.country_name ?? destination.country_code,
    query: spec.query,
    photo: spec.photo,
    days: spec.days,
    interests: spec.interests,
    currency: spec.currency,
    estimated_total: costTotal(copy),
    highlights: highlights(copy),
    built_at: builtAt,
    plan: copy,
  };
}

async function main() {
  const only = new Set(process.argv.slice(2));
  const specs = GUIDES.filter((g) => !only.size || only.has(g.slug));
  if (!specs.length) throw new Error(`No guide named ${[...only].join(', ')}.`);
  await mkdir(out, { recursive: true });
  const session = new Session();
  await session.start();
  const catalog = await session.call('/catalog');
  const builtAt = new Date().toISOString().slice(0, 10);
  for (const spec of specs) {
    console.log(`Building ${spec.slug} (${spec.query})…`);
    const { destination, plan } = await build(session, catalog, spec);
    const guide = toGuide(spec, destination, plan, builtAt);
    await writeFile(`${out}${spec.slug}.json`, `${JSON.stringify(guide)}\n`);
    console.log(
      `  done: ${guide.highlights.join(', ')} · ${guide.currency} ${guide.estimated_total}`,
    );
  }
  // The index lists every guide that has been built, in the order above.
  const index = [];
  for (const spec of GUIDES) {
    const raw = await readFile(`${out}${spec.slug}.json`, 'utf8').catch(() => null);
    if (!raw) continue;
    const guide = JSON.parse(raw);
    guide.highlights = highlights(guide.plan);
    guide.estimated_total = costTotal(guide.plan);
    await writeFile(`${out}${spec.slug}.json`, `${JSON.stringify(guide)}\n`);
    const { plan: _plan, ...summary } = guide;
    index.push(summary);
  }
  await writeFile(`${out}index.json`, `${JSON.stringify(index, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
