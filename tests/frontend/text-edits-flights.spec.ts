import { test, expect } from './fixtures';
import { type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { account, savedTrips, chatChange, postTrip, quickJourney, savedNow } from './helpers';
import { createEmptyPlan } from '../../frontend/src/planner/model';
import { romeDetails } from '../../frontend/src/demo/rome';
async function preview(page: Page) {
  await quickJourney(page);
  await page.goto('/plan');
  await page.goto('/plan?sample=rome&from=Beirut%2C%20Lebanon');
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(page.locator('.preview-table')).toBeVisible();
}
const days = (page: Page) => page.getByRole('group', { name: 'Preview a day' }).getByRole('button');
async function ask(page: Page, text: string) {
  await page.getByLabel('What would you like to change?').fill(text);
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
}
async function save(page: Page) {
  await savedNow(page);
}

test('only text edits remain and old day editor links redirect to the right conversation', async ({
  page,
}) => {
  await account(page);
  await preview(page);
  await save(page);
  await expect(page.getByText('Manual editor', { exact: false })).toHaveCount(0);
  await expect(page.locator('.day-cards')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rename trip', exact: true })).toHaveCount(0);
  await page.goto('/itinerary/day/2/edit');
  await expect(days(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Ask for a change', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'Costs', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit budget', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ask to change budget' })).toBeVisible();
});

test('a named day in chat changes that day and opens it after Apply, preserving other days and private versions', async ({
  page,
}) => {
  await account(page);
  await preview(page);
  await save(page);
  const before = (await savedTrips(page))[0];
  await ask(page, 'In day 2 remove Pantheon');
  await expect(page.getByRole('heading', { name: 'Review changes for day 2' })).toBeVisible();
  await expect(days(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(days(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.preview-table')).not.toContainText('Pantheon');
  await save(page);
  const after = (await savedTrips(page))[0];
  expect(after.days[0].activities.map(({ place_id, ...a }) => a)).toEqual(
    before.days[0].activities.map(({ place_id, ...a }) => a),
  );
  expect(after.days[2].activities.map(({ place_id, ...a }) => a)).toEqual(
    before.days[2].activities.map(({ place_id, ...a }) => a),
  );
  expect(after.version).toBe(2);
});

test('replacement uses a source-backed nearby place and does not invent a price', async ({
  page,
}) => {
  await preview(page);
  await days(page).nth(1).click();
  await ask(page, 'Replace stop 1 with Trevi Fountain');
  await expect(page.getByRole('table', { name: 'Before and after your edit' })).toContainText(
    'Trevi Fountain',
  );
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.preview-table')).toContainText('Trevi Fountain');
  await expect(page.locator('.preview-table .venue-source').first()).toHaveAttribute(
    'href',
    /wikipedia.org/,
  );
  await expect(page.locator('.preview-table')).toContainText('To confirm');
});

test('add honors main-stop cap, removal frees a slot, and the addition is reviewed first', async ({
  page,
}) => {
  await preview(page);
  await days(page).nth(1).click();
  await ask(page, 'Add Trevi Fountain');
  await expect(page.locator('.chat-status')).toContainText('pace');
  await chatChange(page, 'Remove stop 1');
  await ask(page, 'Add Trevi Fountain');
  await expect(page.locator('.preview-table')).not.toContainText('Trevi Fountain');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.preview-table')).toContainText('Trevi Fountain');
});

test('less walking keeps rest, reduces stops, and Undo restores the same schedule', async ({
  page,
}) => {
  await preview(page);
  const before = await page.locator('.preview-table').innerText();
  const count = await page.locator('.preview-table tbody tr').count();
  await chatChange(page, 'Less walking');
  await expect(page.locator('.preview-table tbody tr')).toHaveCount(count - 1);
  await expect(page.locator('.preview-table')).toContainText('Lunch, coffee');
  await page.getByRole('button', { name: 'Undo last chat edit' }).click();
  expect(await page.locator('.preview-table').innerText()).toBe(before);
});

test('a trip changed by route checks cannot receive a stale chat proposal', async ({ page }) => {
  await preview(page);
  await ask(page, 'Start this day at 10:30');
  await page.route('https://routing.openstreetmap.de/**', async (r) => {
    const points = new URL(r.request().url()).pathname.split('/').at(-1)!.split(';');
    await r.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        code: 'Ok',
        routes: [{ legs: points.slice(1).map(() => ({ duration: 420 })) }],
      }),
    });
  });
  await page.getByText('Sources & route checks', { exact: true }).click();
  await page.getByRole('button', { name: 'Check walking routes', exact: true }).click();
  await expect(page.getByText('Walking routes checked', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.chat-status')).toContainText('Your itinerary changed');
});

test('an empty saved day can receive a catalog stop through chat and be reopened', async ({
  page,
}) => {
  await account(page);
  const plan = createEmptyPlan(romeDetails());
  const response = await postTrip(page.request, plan);
  expect(response.ok()).toBe(true);
  await page.goto('/my-trips');
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await chatChange(page, 'Add Colosseum');
  await save(page);
  await page.reload();
  await expect(page.locator('.preview-table')).toContainText('Colosseum');
  await expect(page.locator('.preview-table')).toContainText('Lunch, coffee');
});

test('flights provide a real external search with trip dates and no invented fares when disconnected', async ({
  page,
}) => {
  await page.goto('/example');
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Flights to Rome' })).toBeVisible();
  // The button always answers: here it asks for the departure first.
  await page.getByRole('button', { name: 'Find flights', exact: true }).click();
  await expect(page.getByText('Type the city or airport you are flying from.')).toBeVisible();
  await page.getByLabel('Flying from').fill('Beirut');
  const link = page.getByRole('link', { name: 'Google Flights', exact: false });
  await expect(link).toBeVisible();
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.hostname).toBe('www.google.com');
  expect(url.searchParams.get('q')).toContain('Beirut to Rome');
  // Kayak and Skyscanner need airport codes on both ends.
  await expect(page.getByRole('link', { name: 'Kayak', exact: false })).toHaveCount(0);
  await page.getByLabel('Flying from').fill('bey');
  await page.getByLabel('Arriving at').fill('fco');
  await page.getByLabel('Adults', { exact: true }).selectOption('2');
  await page.getByLabel('Nonstop only').check();
  await page.getByRole('button', { name: 'Find flights', exact: true }).click();
  await expect(
    page.getByText('Live fares are not connected right now', { exact: false }),
  ).toBeVisible();
  await expect(link).toHaveAttribute('href', /BEY%20to%20Rome.*2%20adults.*nonstop/);
  await expect(page.getByRole('link', { name: 'Kayak', exact: false })).toHaveAttribute(
    'href',
    'https://www.kayak.com/flights/BEY-FCO/2027-04-12/2027-04-14/2adults?fs=stops=0',
  );
  await expect(page.getByRole('link', { name: 'Skyscanner', exact: false })).toHaveAttribute(
    'href',
    'https://www.skyscanner.net/transport/flights/bey/fco/270412/270414/?adultsv2=2&preferdirects=true',
  );
  await page.getByLabel('Journey').selectOption('oneway');
  await expect(page.getByRole('link', { name: 'Kayak', exact: false })).toHaveAttribute(
    'href',
    /BEY-FCO\/2027-04-12\/2adults/,
  );
  await expect(page.locator('.flight-offer')).toHaveCount(0);
});

test('flight provider errors leave the itinerary and search input intact', async ({ page }) => {
  await page.route('**/api/flights/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/flights/search', (r) =>
    r.fulfill({ status: 503, json: { error: { message: 'Flight prices could not be checked.' } } }),
  );
  await page.goto('/example');
  const total = await page.getByTestId('itinerary-total').innerText();
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await page.getByLabel('Flying from').fill('BEY');
  await page.getByRole('button', { name: 'Find flights', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not be checked');
  await expect(page.getByLabel('Flying from')).toHaveValue('BEY');
  expect(await page.getByTestId('itinerary-total').innerText()).toBe(total);
});

test('current provider offers show actual source, totals and airport-local segments without a fake booking action', async ({
  page,
}) => {
  const checkedAt = Date.now();
  await page.clock.install({ time: new Date(checkedAt) });
  await page.route('**/api/flights/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/flights/search', (r) =>
    r.fulfill({
      json: {
        source: 'Duffel',
        live: true,
        checked_at: new Date().toISOString(),
        offers: [
          {
            amount: '240.50',
            expires_at: new Date(checkedAt + 1200000).toISOString(),
            currency: 'EUR',
            journeys: [
              [
                {
                  from: 'BEY',
                  to: 'FCO',
                  departure: '2027-04-12T09:00:00',
                  arrival: '2027-04-12T11:00:00',
                  carrier: 'ME',
                  operator: 'Middle East Airlines',
                  number: '231',
                },
              ],
            ],
          },
        ],
      },
    }),
  );
  await page.goto('/example');
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await page.getByLabel('Flying from').fill('BEY');
  await page.getByLabel('Journey', { exact: true }).selectOption('oneway');
  await page.getByRole('button', { name: 'Find flights', exact: true }).click();
  await expect(page.locator('.flight-price')).toHaveText('EUR 240.50');
  await expect(page.getByRole('region', { name: 'Flight search results' })).toContainText('Duffel');
  await expect(page.locator('.flight-offer')).toContainText('BEY → FCO');
  await page.clock.fastForward(1200001);
  await expect(page.locator('.flight-offer')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('expired');
  await page.getByLabel('Adults', { exact: true }).selectOption('2');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('flight endpoints enforce CSRF and reject malformed searches before provider dispatch', async ({
  page,
}) => {
  expect((await page.request.post('/api/flights/search', { data: {} })).status()).toBe(403);
  const session = await (await page.request.get('/api/session')).json();
  const headers = { 'X-CSRF-Token': session.csrf_token };
  expect(
    (
      await page.request.post('/api/flights/search', {
        headers,
        data: {
          details: romeDetails(),
          origin: 'https://evil.example',
          adults: 1,
          round_trip: true,
          non_stop: true,
        },
      })
    ).status(),
  ).toBe(422);
  const r = await page.request.post('/api/flights/search', {
    headers,
    data: { details: romeDetails(), origin: 'BEY', adults: 1, round_trip: true, non_stop: true },
  });
  expect(r.status()).toBe(503);
  expect((await r.json()).error.message).toBeTruthy();
});

for (const width of [375, 1440])
  test(`simplified schedule, costs, flights and chat proposals fit and pass accessibility at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 950 });
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
    await account(page);
    await preview(page);
    async function check(label: string) {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        label,
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        label,
      ).toEqual([]);
      await page.screenshot({ path: `test-results/clean-${label}-${width}.png`, fullPage: true });
    }
    await check('schedule');
    await ask(page, 'Less walking');
    await check('proposal');
    await page.getByRole('button', { name: 'Keep original', exact: true }).click();
    await page.getByRole('link', { name: 'Costs', exact: true }).click();
    await check('costs');
    await page.getByRole('link', { name: 'Flights', exact: true }).click();
    await page.getByLabel('Flying from').fill('BEY');
    await check('flights');
    await page
      .getByRole('navigation', { name: 'Itinerary sections' })
      .getByRole('link', { name: 'Itinerary', exact: true })
      .click();
    await save(page);
    for (const path of ['/', '/my-trips', '/account', '/plan', '/does-not-exist']) {
      await page.goto(path);
      await check(path.replaceAll('/', '') || 'home');
    }
  });

test('mobile map opens from one control, keeps usable directions on tile failure and selects its schedule row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 950 });
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await page.goto('/example');
  await page.getByRole('button', { name: 'Show map', exact: true }).click();
  await expect(page.locator('.google-route-actions a').first()).toHaveAttribute(
    'href',
    /travelmode=walking/,
  );
  await expect(page.getByRole('heading', { name: 'The map couldn’t load.' })).toBeVisible();
  await page.getByRole('button', { name: 'Show Museum visit on the map', exact: true }).click();
  await expect(page.locator('.preview-table tr.selected')).toContainText('Museum visit');
  await page.getByRole('button', { name: 'Hide map', exact: true }).first().click();
  await expect(page.locator('.google-route-actions')).toBeHidden();
});

test('legacy map bookmarks open the selected day map on mobile', async ({ page }) => {
  await account(page);
  await preview(page);
  await save(page);
  await page.setViewportSize({ width: 375, height: 950 });
  await page.goto('/itinerary/day/2#day-locations');
  await expect(days(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Hide map', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(page.locator('.google-route-actions a').first()).toBeVisible();
});

test('flight page has its own title and account entry returns to the same trip flights', async ({
  page,
}) => {
  await page.goto('/example');
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await expect(page).toHaveTitle('Flights — Itinerary');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Sign in', exact: true })
    .click();
  await expect(page).toHaveURL(/next=flights/);
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Your name').fill('Flight flow check');
  await page.getByLabel('Email address').fill(`flight-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Flight-flow-check-2026');
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill('Flight-flow-check-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/flights$/);
  await expect(page).toHaveTitle('Flights — Itinerary');
  await expect(page.getByRole('heading', { name: 'Flights to Rome', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
});

test('flights search every airport of the city until one is picked and turn a typed city into its airport code', async ({
  page,
}) => {
  await page.goto('/example');
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  const near = page.getByRole('group', { name: 'Airports near Rome' });
  await expect(near.getByRole('button', { name: /FCO/ })).toBeVisible();
  // No airport picked: Ciampino and Fiumicino are searched together (Google Flights finds
  // nothing for some routes into Ciampino alone).
  await expect(page.getByLabel('Arriving at')).toHaveValue('');
  await expect(page.getByLabel('Arriving at')).toHaveAttribute('placeholder', 'All airports');
  await near.getByRole('button', { name: /FCO/ }).click();
  await expect(page.getByLabel('Arriving at')).toHaveValue('FCO');
  await expect(near.getByRole('button', { name: /FCO/ })).toHaveAttribute('aria-pressed', 'true');
  // Picking it again goes back to all airports.
  await near.getByRole('button', { name: /FCO/ }).click();
  await expect(page.getByLabel('Arriving at')).toHaveValue('');
  await near.getByRole('button', { name: /FCO/ }).click();
  await page.getByLabel('Flying from').fill('Beirut');
  const from = page.getByRole('group', { name: 'Airports to fly from' });
  await from.getByRole('button', { name: /BEY/ }).click();
  await expect(page.getByLabel('Flying from')).toHaveValue('BEY');
  await expect(from).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Kayak', exact: false })).toHaveAttribute(
    'href',
    /\/flights\/BEY-FCO\/2027-04-12\/2027-04-14\/1adults$/,
  );
  // The server refuses junk queries rather than passing them on.
  expect((await page.request.get('/api/airports?q=%3Cb%3E')).status()).toBe(422);
  expect((await page.request.get('/api/airports?q=a')).status()).toBe(422);
  expect((await page.request.get('/api/airports/near?destination_id=0')).status()).toBe(422);
});
