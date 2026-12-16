import { test, expect } from './fixtures';
import { account, postTrip } from './helpers';
import { createRomePlan } from '../../frontend/src/demo/rome';

function privatePlan() {
  return {
    ...createRomePlan(),
    planning: {
      method: 'curated',
      routes: 'estimated',
      preferences: {
        focus: ['History'],
        pace: 2,
        start: '09:30',
        walking: 'walk',
        avoid: [],
        exclude: 'my ex lives near Trastevere',
        interests_text: 'private note about my birthday',
        stay: {
          label: 'Hotel Artemide, 22, Via Nazionale',
          latitude: 41.9008284,
          longitude: 12.4936066,
          source_url: 'https://www.openstreetmap.org/node/6782516460',
        },
      },
    },
  } as const;
}

async function csrf(page: import('@playwright/test').Page) {
  return (await (await page.request.get('/api/session')).json()).csrf_token as string;
}

test('a saved trip can be shared read-only, without private notes, and turned off', async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await account(page);
  const plan = privatePlan();
  expect((await postTrip(page.request, plan)).status()).toBe(200);
  await page.goto('/my-trips');
  await page.getByRole('button', { name: 'Open trip', exact: true }).first().click();
  await page.getByRole('button', { name: 'Copy share link', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/shared\/[A-Za-z0-9_-]{43}$/);

  const visitor = await browser.newContext();
  const guest = await visitor.newPage();
  await guest.route('**/api/weather?*', (r) => r.fulfill({ status: 503, json: {} }));
  const response = guest.waitForResponse((r) => r.url().includes('/api/shared?'));
  await guest.goto(link);
  const body = await (await response).json();
  await expect(guest.getByText('Shared itinerary · view only')).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Three days in Rome' })).toBeVisible();
  await expect(guest.locator('.preview-table')).toContainText('Museum visit');
  await expect(guest.getByText('Ask for a change')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Copy share link' })).toHaveCount(0);
  expect(JSON.stringify(body)).not.toMatch(/Artemide|birthday|Trastevere|version/);

  await page.getByRole('button', { name: 'Turn off link', exact: true }).click();
  await expect(page.locator('.tool-status')).toContainText('turned off');
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'This trip isn’t available' })).toBeVisible();
  await visitor.close();
});

test('only the owner can share, and a new link replaces the old one', async ({ page, browser }) => {
  await account(page);
  const plan = privatePlan();
  await postTrip(page.request, plan);
  const share = async (p = page) =>
    p.request.post('/api/trips/share', {
      headers: { 'X-CSRF-Token': await csrf(p) },
      data: { trip_id: plan.id },
    });
  const first = (await (await share()).json()).token;
  const second = (await (await share()).json()).token;
  expect(first).not.toBe(second);
  expect((await page.request.get(`/api/shared?token=${first}`)).status()).toBe(404);
  expect((await page.request.get(`/api/shared?token=${second}`)).status()).toBe(200);
  for (const token of ['short', `${second.slice(0, 42)}!`, 'A'.repeat(43)])
    expect(
      (await page.request.get(`/api/shared?token=${encodeURIComponent(token)}`)).status(),
    ).toBe(404);

  const other = await browser.newContext();
  const stranger = await other.newPage();
  expect((await share(stranger)).status()).toBe(401);
  await account(stranger);
  expect((await share(stranger)).status()).toBe(404);
  await other.close();
});
