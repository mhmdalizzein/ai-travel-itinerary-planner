import { categoryNames, cents, isSample, type Activity, type Plan } from './model';
import { cityOfDay, routeName, tripCities } from './cities';
import { stayName } from './stay';
import type { TripCostParts } from './TripCost';
import type { Offer } from './GettingThere';

/** Text from the plan or a provider, safe to place in the document. */
const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** Only plain web addresses become links. */
const safeUrl = (url: string) => (/^https?:\/\/[^\s"'<>]+$/.test(url) ? url : '');

// Sentences that describe how the plan was checked, not the place: kept in the app, left out here.
const PLUMBING = [
  /Identity and coordinates checked[^.]*\.\s*/g,
  /Catalog preview, not live AI\.\s*/g,
  /Visit duration is suggested[^.]*\.\s*/g,
  /Walking time is an unverified estimate\.\s*/g,
  /Nothing is booked\.\s*/g,
  /No availability or reservation is assumed\.\s*/g,
  /Check opening hours before you go\.\s*/g,
];

/** A stop's notes as one short line, and its links (website, Wikipedia) apart. */
function tidy(notes: string) {
  const links: { label: string; href: string }[] = [];
  let text = notes;
  text = text.replace(/Source:\s*(https?:\/\/\S+?)\.?(?=\s|$)/g, (_, url: string) => {
    if (safeUrl(url))
      links.push({ label: url.includes('wikipedia.org') ? 'Wikipedia' : 'Source', href: url });
    return '';
  });
  text = text.replace(
    /Listed on OpenStreetMap:\s*\S+((?:\s*·\s*https?:\/\/\S+?)*)\.?(?=\s|$)/g,
    (_, rest: string) => {
      for (const url of rest.match(/https?:\/\/\S+/g) ?? []) {
        const clean = url.replace(/[.,;]$/, '');
        if (safeUrl(clean)) links.push({ label: 'Website', href: clean });
      }
      return '';
    },
  );
  for (const rule of PLUMBING) text = text.replace(rule, '');
  text = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,])/g, '$1')
    .trim();
  return { text, links };
}
const whole = (value: number, currency: string) =>
  `${currency} ${Math.round(value / 100).toLocaleString('en-US')}`;

function exact(value: string | null, currency: string) {
  if (value === null) return 'Price to confirm';
  try {
    return `${currency} ${(cents(value) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  } catch {
    return 'Price to confirm';
  }
}

function dateText(iso: string, withYear = false) {
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return esc(iso);
  return date.toLocaleDateString('en-GB', {
    weekday: withYear ? undefined : 'long',
    day: 'numeric',
    month: 'long',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
}

function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

function mapLink(activity: Activity) {
  const p = activity.place;
  if (!p || p.latitude === null || p.longitude === null) return '';
  const href = `https://www.google.com/maps/search/?api=1&query=${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`;
  return `<a href="${esc(href)}">Map</a>`;
}

function flightHtml(offer: Offer, label: string, currency: string) {
  const stops = offer.stops ? `${offer.stops} ${offer.stops === 1 ? 'stop' : 'stops'}` : 'Nonstop';
  return `<div class="row"><span class="tag">${esc(label)}</span><div><strong>${esc(offer.from)} → ${esc(offer.to)}</strong> · ${esc(offer.airlines.join(', '))} · ${stops} · ${hours(offer.minutes)}<br><span class="muted">Leaves ${esc(offer.depart)}, arrives ${esc(offer.arrive)}${offer.flights.length ? ` · ${esc(offer.flights.join(', '))}` : ''}</span></div><b>${exact(offer.price, currency)}</b></div>`;
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#faf2ec;color:#1b1917;font:15px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:860px;margin:0 auto;padding:40px 24px 64px}
h1,h2{font-family:"DM Serif Display",Georgia,"Times New Roman",serif;font-weight:400;margin:0}
h1{font-size:42px;line-height:1.1}
h2{font-size:28px;margin:40px 0 14px}
a{color:#1b1917;text-decoration-color:#b8b0a9;text-underline-offset:2px}
.muted{color:#6b645e}
.lead{margin:8px 0 0;font-size:17px}
.costs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:24px 0 0}
.costs div{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:12px 14px}
.costs span{display:block;font-size:12px;color:#6b645e}
.costs b{font-size:20px;font-weight:600}
.costs .total{background:#2b2826;border-color:#2b2826;color:#fff}
.costs .total span{color:#e9e2dc}
.route{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0;padding:0;list-style:none}
.route li{border:1px solid #b8b0a9;border-radius:999px;padding:4px 12px;font-size:14px;background:#fff}
.card{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:6px 18px}
.row{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:start;padding:12px 0;border-bottom:1px solid #eee5de}
.row:last-child{border-bottom:0}
.tag{font-size:12px;border:1px solid #b8b0a9;border-radius:999px;padding:2px 10px;white-space:nowrap}
.day{break-inside:avoid-page;margin:0 0 18px}
.day header{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:0 0 8px}
.day h3{margin:0;font-size:19px;font-weight:600}
.stop{display:grid;grid-template-columns:62px 30px 1fr auto;gap:12px;padding:14px 0;border-bottom:1px solid #eee5de;break-inside:avoid}
.stop:last-child{border-bottom:0}
.time{font-variant-numeric:tabular-nums;font-weight:600}
.time small{display:block;font-weight:400;color:#6b645e}
.num{width:26px;height:26px;border-radius:50%;background:#2b2826;color:#fff;display:grid;place-items:center;font-size:13px;font-weight:600}
.stop h4{margin:0;font-size:16px;font-weight:600}
.stop p{margin:3px 0 0;font-size:14px}
.price{text-align:right;font-size:14px;white-space:nowrap}
.walk{font-size:13px;color:#6b645e;margin:0 0 0 104px;padding:2px 0}
.links{font-size:13px}
footer{margin:40px 0 0;font-size:13px;color:#6b645e}
@media (max-width:600px){h1{font-size:32px}.stop{grid-template-columns:52px 26px 1fr}.price{grid-column:3;text-align:left}.walk{margin-left:0}}
@media print{body{background:#fff}main{padding:0}.card,.costs div{border-color:#ccc}a{text-decoration:none}}
`;

/**
 * The whole trip as one tidy page to keep, print or send: a summary with the costs, the way there
 * and the hotel when known, then every day hour by hour with its places, maps and prices. Only what
 * the plan and the sources hold is written; anything unknown says so.
 */
export function planDocument(plan: Plan, cost?: TripCostParts) {
  const currency = plan.details.currency_code;
  const cities = tripCities(plan);
  const multi = cities.length > 1;
  const days = plan.days.length;
  const parts: string[] = [];

  // Summary figures.
  const tiles = [
    cost
      ? `<div class="total"><span>${cost.complete ? 'Whole trip, 1 traveller' : 'So far, 1 traveller'}</span><b>${whole(cost.total, currency)}</b></div>`
      : '',
    cost
      ? `<div><span>Flights</span><b>${cost.fare !== null ? whole(cost.fare, currency) : 'To add'}</b></div>`
      : '',
    cost && cost.nights > 0 && !multi
      ? `<div><span>Hotel, ${cost.nights} ${cost.nights === 1 ? 'night' : 'nights'}</span><b>${cost.hotel !== null ? whole(cost.hotel, currency) : 'To add'}</b></div>`
      : '',
    `<div><span>Activities &amp; food (estimate)</span><b>${whole(cost ? cost.activities.known : 0, currency)}</b></div>`,
  ].join('');

  // Getting there.
  if (cost?.there) {
    parts.push(
      `<h2>Getting there</h2><div class="card">${flightHtml(cost.there, cost.roundTrip ? 'Round trip' : 'Flight', currency)}${cost.home ? flightHtml(cost.home, 'Home', currency) : ''}</div><p class="muted">Cheapest fare found on Google Flights, per person. Fares change until you book${safeUrl(cost.fareLink) ? `: <a href="${esc(cost.fareLink)}">see it on Google Flights</a>` : ''}.</p>`,
    );
  }

  // Where you stay.
  const stays = cities
    .map((c) => {
      const label = c.stay ? esc(stayName(c.stay)) : '';
      const priced =
        !multi && cost?.hotelPrice
          ? `${cost.hotelChosen ? '' : esc(cost.hotelPrice.name) + ' · '}${exact(cost.hotelPrice.per_night, currency)} a night, ${exact(cost.hotelPrice.total, currency)} in total`
          : '';
      if (!label && !priced) return '';
      return `<div class="row"><span class="tag">${esc(c.destination.city_name)}</span><div><strong>${label || 'Suggested hotel'}</strong>${c.stay && c.stay.label !== stayName(c.stay) ? `<br><span class="muted">${esc(c.stay.label)}</span>` : ''}${priced ? `<br>${priced}` : ''}</div><span></span></div>`;
    })
    .filter(Boolean);
  if (stays.length) parts.push(`<h2>Where you stay</h2><div class="card">${stays.join('')}</div>`);

  // Day by day.
  parts.push('<h2>Day by day</h2>');
  plan.days.forEach((day, index) => {
    const city = multi ? cityOfDay(plan, index).destination.city_name : '';
    const stops = day.activities
      .map((a, n) => {
        const walk =
          a.travel_minutes_before && n > 0
            ? `<div class="walk">${a.travel_minutes_before} min to get here (estimate)</div>`
            : '';
        const paid = a.costs.filter(
          (c) => c.estimated_amount === null || cents(c.estimated_amount) > 0,
        );
        const prices = paid.length
          ? paid
              .map(
                (c) =>
                  `${categoryNames[c.category]} ${c.estimated_amount === null ? 'to confirm' : exact(c.estimated_amount, currency)}`,
              )
              .join('<br>')
          : a.costs.length
            ? 'Free'
            : '';
        const { text, links } = tidy(a.notes);
        const linkRow = [
          mapLink(a),
          ...links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`),
        ]
          .filter(Boolean)
          .join(' · ');
        return `${walk}<div class="stop"><div class="time">${esc(a.start_time)}<small>${esc(a.end_time)}</small></div><div class="num">${n + 1}</div><div><h4>${esc(a.title)}</h4>${a.place && a.place.name !== a.title ? `<p class="muted">${esc(a.place.name)}</p>` : ''}${text ? `<p>${esc(text)}</p>` : ''}${linkRow ? `<p class="links">${linkRow}</p>` : ''}</div><div class="price">${prices}</div></div>`;
      })
      .join('');
    parts.push(
      `<section class="day"><header><h3>Day ${index + 1} · ${dateText(day.day_date)}</h3><span class="muted">${city ? `${esc(city)} · ` : ''}${esc(day.day_title)}</span></header><div class="card">${stops || '<p class="muted">No stops added yet.</p>'}</div></section>`,
    );
  });

  const sample = isSample(plan);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(plan.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p class="muted">${esc(routeName(plan))}${cost?.origin ? ` · from ${esc(cost.origin)}` : ''}</p>
<h1>${esc(plan.title)}</h1>
<p class="lead">${dateText(plan.details.start_date, true)} – ${dateText(plan.details.end_date, true)} · ${days} ${days === 1 ? 'day' : 'days'}</p>
${multi ? `<ul class="route">${cities.map((c) => `<li>${esc(c.destination.city_name)} · ${c.days} ${c.days === 1 ? 'day' : 'days'}</li>`).join('')}</ul>` : ''}
<div class="costs">${tiles}</div>
${parts.join('\n')}
<footer>${sample ? 'Example itinerary. ' : ''}Times between stops, meals and activity prices are estimates; fares and hotel prices are the lowest found when this was saved and can change. Check opening hours before you go. Saved ${dateText(new Date().toISOString().slice(0, 10), true)}.</footer>
</main>
</body>
</html>
`;
}
