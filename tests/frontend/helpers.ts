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

// Older outline/edit regressions deliberately exercise the preserved manual layout.
export async function openManualFields(page: Page) {
  if (new URL(page.url()).pathname === '/plan') {
    await expect(page.locator('.guided-planner')).toBeVisible();
    await page.getByText('Advanced tools', { exact: true }).click();
    await page.getByRole('link', { name: 'Open all trip fields', exact: true }).click();
  }
}
