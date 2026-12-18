import { expect, type Page, type APIRequestContext } from '@playwright/test';
import type { Plan } from '../../frontend/src/planner/model';
export const testPassword = 'Regression-check-2026-private';
export async function account(page: Page) {
  const current = await (await page.request.get('/api/session')).json();
  if (current.user) return { ...current, email: current.user.email };
  const email = `regression-${crypto.randomUUID()}@example.test`;
  const response = await page.request.post('/api/auth/register', {
    headers: { 'X-CSRF-Token': current.csrf_token },
    data: { full_name: 'Regression check', email, password: testPassword },
  });
  expect(response.status(), await response.text()).toBe(201);
  return { ...(await response.json()), email };
}
export async function savedTrips(page: Page): Promise<Plan[]> {
  const response = await page.request.get('/api/trips');
  expect(response.status()).toBe(200);
  return (await response.json()).trips;
}
export async function postTrip(api: APIRequestContext, plan: Plan) {
  const session = await (await api.get('/api/session')).json();
  return api.post('/api/trips/save', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: { plan, expected_version: plan.version ?? null },
  });
}

export async function chatChange(page: Page, text: string) {
  if (!(await page.getByLabel('What would you like to change?').count()))
    await page
      .getByRole('navigation', { name: 'Itinerary sections' })
      .getByRole('link', { name: 'Itinerary', exact: true })
      .click();
  await page.getByLabel('What would you like to change?').fill(text);
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
}

/** Chat and save tests: the journey from the departure city answers at once. The PHP
 * development server on Windows handles one request at a time, so a slow offline lookup
 * would otherwise hold up proposals and saves. */
export async function quickJourney(page: Page) {
  await page.route('**/api/getting-there', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Travel options are unavailable right now.' }),
    }),
  );
}

/** Trips save themselves: wait until the header says Saved. */
export async function savedNow(page: Page) {
  await expect(page.locator('.save-indicator')).toHaveAttribute('data-state', 'saved', {
    timeout: 15_000,
  });
}
