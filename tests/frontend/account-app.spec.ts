import { openManualFields } from './helpers';
import {
  test,
  expect,
  request as requests,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createEmptyPlan, type Plan } from '../../frontend/src/planner/model';
import { createRomePlan, romeDetails } from '../../frontend/src/demo/rome';
import { tripSearchFromState } from '../../frontend/src/trip-search';

const password = 'Account-check-2026-private';
async function register(api: APIRequestContext) {
  const email = `check-${crypto.randomUUID()}@example.test`;
  const session = await (await api.get('/api/session')).json();
  const response = await api.post('/api/auth/register', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: { full_name: 'Trip verification', email, password },
  });
  expect(response.status(), await response.text()).toBe(201);
  return { ...(await response.json()), email };
}
async function save(
  api: APIRequestContext,
  plan: Plan,
  token: string,
  expected: number | null = null,
) {
  const response = await api.post('/api/trips/save', {
    headers: { 'X-CSRF-Token': token },
    data: { plan, expected_version: expected },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).trip as Plan;
}
const navigation = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('Home is explicit and trip history requires real sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(navigation(page).getByRole('link', { name: 'Home', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    page.getByRole('heading', { name: 'Plan your next trip.', exact: true }),
  ).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem(
      'itinerary.guest.trips.v1',
      JSON.stringify([{ title: 'Private legacy trip' }]),
    ),
  );
  await expect(navigation(page).getByRole('link', { name: 'My trips', exact: true })).toHaveCount(
    0,
  );
  await page.goto('/my-trips');
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByText('Private legacy trip')).toHaveCount(0);
  await expect(page.getByText(/Browser storage|Continue as guest/)).toHaveCount(0);
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  await navigation(page).getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('homepage search survives registration and creates a private saved draft', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption('1');
  await page.getByLabel('Start date', { exact: true }).fill('2027-02-02');
  await page.getByLabel('End date', { exact: true }).fill('2027-02-05');
  await expect(page.getByLabel('Destination city')).toHaveValue('1');
  await navigation(page).getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Your name').fill('Planning verification');
  await page.getByLabel('Email address').fill(`journey-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('1');
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2027-02-02');
  await page.getByLabel('Total trip budget').fill('300');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details', exact: true }).click();
  await page.getByRole('button', { name: 'Create itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Beirut trip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account', exact: true })).toBeDisabled();
  await navigation(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  await expect(page.locator('.saved-trip')).toContainText('0 of 4 days planned');
  await expect(page.locator('.saved-trip')).toContainText('No activities added');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open trip', exact: true })).toBeVisible();
});

test('sign-out hides history and signing back in restores account trips', async ({ page }) => {
  const account = await register(page.request);
  await save(page.request, createEmptyPlan(romeDetails()), account.csrf_token);
  await page.goto('/my-trips');
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  await navigation(page).getByRole('link', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Plan your next trip.', exact: true }),
  ).toBeVisible();
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  await expect(navigation(page).getByRole('link', { name: 'My trips', exact: true })).toHaveCount(
    0,
  );
  await navigation(page).getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  const workKeys = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((k) => k.startsWith('itinerary.working')),
  );
  expect(workKeys).toEqual([]);
});

test('account isolation, CSRF, input validation, and saved versions are enforced by the server', async ({
  page,
  baseURL,
}) => {
  const a = await register(page.request);
  const original = await save(page.request, createRomePlan(), a.csrf_token);
  const other = await requests.newContext({ baseURL });
  try {
    const b = await register(other);
    expect((await (await other.get('/api/trips')).json()).trips).toEqual([]);
    expect((await other.get(`/api/trips?id=${original.id}`)).status()).toBe(404);
    expect(
      (
        await other.post('/api/trips/save', {
          headers: { 'X-CSRF-Token': b.csrf_token },
          data: { plan: original, expected_version: original.version },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await other.post('/api/trips/remove', {
          headers: { 'X-CSRF-Token': b.csrf_token },
          data: { id: original.id, version: original.version },
        })
      ).status(),
    ).toBe(404);
    expect(
      (await page.request.post('/api/trips/save', { data: { plan: original } })).status(),
    ).toBe(403);
    const updated = await save(
      page.request,
      { ...original, title: 'Latest account version' },
      a.csrf_token,
      original.version!,
    );
    expect(updated.version).toBe(original.version! + 1);
    expect(
      (
        await page.request.post('/api/trips/save', {
          headers: { 'X-CSRF-Token': a.csrf_token },
          data: { plan: original, expected_version: original.version },
        })
      ).status(),
    ).toBe(409);
    const broken = structuredClone(updated);
    broken.days[0].activities[1].start_time = '09:00';
    expect(
      (
        await page.request.post('/api/trips/save', {
          headers: { 'X-CSRF-Token': a.csrf_token },
          data: { plan: broken, expected_version: updated.version },
        })
      ).status(),
    ).toBe(422);
    const stored = (await (await page.request.get(`/api/trips?id=${original.id}`)).json()).trip;
    expect(stored.title).toBe('Latest account version');
    expect(stored.version).toBe(updated.version);
  } finally {
    await other.dispose();
  }
});

test('the layout fits small phones, tablets and intermediate desktop widths', async ({ page }) => {
  const account = await register(page.request);
  await save(page.request, createEmptyPlan(romeDetails()), account.csrf_token);
  for (const width of [320, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ['/', '/my-trips', '/trips/new', '/account', '/help']) {
      await page.goto(url, { waitUntil: 'networkidle' });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${url} at ${width}`,
      ).toBe(true);
    }
  }
});

test('search state rejects unsupported cities and impossible date ranges', () => {
  const valid = { destination_id: '1', start_date: '2027-02-02', end_date: '2027-02-05' };
  expect(tripSearchFromState({ tripSearch: valid })).toEqual(valid);
  expect(tripSearchFromState({ tripSearch: { ...valid, destination_id: '9999' } })).toBeNull();
  expect(tripSearchFromState({ tripSearch: { ...valid, end_date: '2027-02-01' } })).toBeNull();
  expect(tripSearchFromState({ tripSearch: { ...valid, start_date: '2027-02-30' } })).toBeNull();
});
