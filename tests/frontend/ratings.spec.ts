import { test, expect } from './fixtures';
import { account, postTrip } from './helpers';
import { createRomePlan } from '../../frontend/src/demo/rome';

async function csrf(page: import('@playwright/test').Page) {
  return (await (await page.request.get('/api/session')).json()).csrf_token as string;
}

test('a traveller rates stops of a saved trip, and the ratings stay in their account', async ({
  page,
  browser,
}) => {
  await account(page);
  const plan = createRomePlan();
  expect((await postTrip(page.request, plan)).status()).toBe(200);
  await page.goto('/my-trips');
  await page.getByRole('button', { name: 'Open trip', exact: true }).first().click();

  const firstStop = plan.days[0].activities.find((a) => a.place)!;
  const group = page.getByRole('group', { name: `Rate ${firstStop.title}` });
  await expect(group).toBeVisible();
  await expect(page.getByRole('group', { name: 'Rate Lunch, coffee & free time' })).toHaveCount(0);
  const good = group.getByRole('button', { name: /Good fit/ });
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/ratings/set'));
  await good.click();
  expect((await saved).status()).toBe(200);
  await expect(good).toHaveAttribute('aria-pressed', 'true');

  const stored = async () =>
    (await (await page.request.get(`/api/ratings?trip_id=${plan.id}`)).json()).ratings;
  expect(await stored()).toEqual({ [firstStop.activity_id]: { rating: 1, reason: '' } });

  await group.getByRole('button', { name: /Not for me/ }).click();
  await expect(group.getByRole('button', { name: /Not for me/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(good).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(stored).toEqual({ [firstStop.activity_id]: { rating: -1, reason: '' } });

  await page.reload();
  await expect(
    page
      .getByRole('group', { name: `Rate ${firstStop.title}` })
      .getByRole('button', { name: /Not for me/ }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page
    .getByRole('group', { name: `Rate ${firstStop.title}` })
    .getByRole('button', { name: /Not for me/ })
    .click();
  await expect.poll(stored).toEqual({});

  const set = (p: import('@playwright/test').Page, data: object) =>
    csrf(p).then((token) =>
      p.request.post('/api/ratings/set', { headers: { 'X-CSRF-Token': token }, data }),
    );
  const valid = { trip_id: plan.id, activity_id: firstStop.activity_id, rating: 1 };
  expect((await set(page, { ...valid, rating: 5 })).status()).toBe(422);
  expect((await set(page, { ...valid, reason: '<b>x</b>' })).status()).toBe(422);
  expect((await set(page, { ...valid, activity_id: 'not-in-this-trip' })).status()).toBe(404);

  const other = await browser.newContext();
  const stranger = await other.newPage();
  await account(stranger);
  expect((await set(stranger, valid)).status()).toBe(404);
  expect(
    (await (await stranger.request.get(`/api/ratings?trip_id=${plan.id}`)).json()).ratings,
  ).toEqual({});
  await other.close();
});

test('guests and unsaved trips show no rating buttons', async ({ page }) => {
  await page.goto('/example');
  await expect(page.locator('.preview-table')).toBeVisible();
  await expect(page.locator('.stop-rating')).toHaveCount(0);
  expect((await page.request.get('/api/ratings?trip_id=x')).status()).toBe(401);
});
