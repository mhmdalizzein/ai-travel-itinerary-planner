import { test, expect } from './fixtures';
import { savedNow } from './helpers';

import AxeBuilder from '@axe-core/playwright';

test('The planning form builds through the PHP and Python backend without review or preference-page redirects', async ({
  page,
}) => {
  const paths: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname);
  });
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await page.getByLabel('Earliest activity').fill('10:30');
  await page
    .getByLabel('How would you like your days to feel?')
    .fill('Three main activities with time for lunch');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByLabel('What should we leave out?').fill('Museums');
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/planning/preview') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Rome at your pace', exact: true })).toBeVisible();
  expect(paths).not.toContain('/trips/review');
  expect(paths).not.toContain('/trips/preferences');
  await page.getByText('Sources & route checks', { exact: true }).click();
  await expect(page.getByText('Starts no earlier than 10:30.', { exact: false })).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/one traveler|1 traveler/i);
});

test('all five answers survive sign-in and registration from the planning page', async ({
  page,
}) => {
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await page.getByLabel('Earliest activity').fill('10:30');
  await page
    .getByLabel('How would you like your days to feel?')
    .fill('Relaxed days with coffee breaks');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByLabel('What should we leave out?').fill('Museums');
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Sign in', exact: true })
    .click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create an account', exact: true })).toBeVisible();
  await page.getByLabel('Your name').fill('Unified planner check');
  await page.getByLabel('Email address').fill(`unified-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Unified-planning-check-2026');
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill('Unified-planning-check-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.locator('.answers-table')).toContainText('Rome, Italy');
  await expect(page.locator('.answers-table')).toContainText('10:30');
  await expect(page.locator('.answers-table')).toContainText('Relaxed days with coffee breaks');
  await expect(page.locator('.answers-table')).toContainText('Museums');
  await page.reload();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await expect(page.getByLabel('Earliest activity')).toHaveValue('10:30');
});

test('backend failure retains inputs and does not replace the current trip', async ({ page }) => {
  await page.goto('/example');
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Plan a trip', exact: true }).click();
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  if (await page.getByRole('dialog', { name: 'Use the Rome example?' }).isVisible())
    await page.getByRole('button', { name: 'Use example answers', exact: true }).click();
  await page.route('**/api/planning/preview', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'The planning service is unavailable.' } }),
    }),
  );
  await page.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Replace the open itinerary?' })
    .getByRole('button', { name: 'Build itinerary', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText('unavailable');
  await expect(page.locator('.answers-table')).toContainText('200.00');
  await page.getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165/);
});

for (const width of [375, 1440])
  test(`unified form fits and has accessible controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await page.goto('/plan');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(
      (
        await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    ).toEqual([]);
    await page.screenshot({ path: `test-results/unified-${width}.png`, fullPage: true });
  });

test('the Python-built itinerary survives registration, database save and reopening', async ({
  page,
}) => {
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await page.getByLabel('Earliest activity').fill('10:30');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await page.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rome at your pace', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in to save trip', exact: true }).click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create an account', exact: true })).toBeVisible();
  await page.getByLabel('Your name').fill('Backend persistence check');
  await page.getByLabel('Email address').fill(`python-plan-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Backend-persistence-check-2026');
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill('Backend-persistence-check-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await savedNow(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'My trips', exact: true })
    .click();
  await page.reload();
  await page.getByRole('link', { name: 'Continue planning', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rome at your pace', exact: true })).toBeVisible();
  await page.getByText('Sources & route checks', { exact: true }).click();
  await expect(page.getByText('Starts no earlier than 10:30.', { exact: false })).toBeVisible();
  const stored = await (await page.request.get('/api/trips')).json();
  expect(stored.trips[0].days[0].activities[0].notes).toContain('Catalog preview, not live AI.');
  expect(stored.trips[0].planning.preferences.start).toBe('10:30');
});

test('the PHP planning boundary enforces CSRF and rejects forged trip inputs', async ({ page }) => {
  const status = await page.request.get('/api/planning/status');
  expect(status.status()).toBe(200);
  expect((await status.json()).live_generation).toBe(false);
  const denied = await page.request.post('/api/planning/preview', { data: {} });
  expect(denied.status()).toBe(403);
  const session = await (await page.request.get('/api/session')).json();
  const invalid = await page.request.post('/api/planning/preview', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: {
      details: {
        destination_id: 999,
        start_date: '2027-04-12',
        end_date: '2027-04-14',
        budget_amount: '200.00',
        currency_code: 'EUR',
        interest_ids: [1],
      },
      preferences: {},
    },
  });
  expect(invalid.status()).toBe(422);
  expect((await invalid.json()).error.fields.destination_id).toBeTruthy();
});

test('the Rome example asks where the trip starts before it can be built', async ({ page }) => {
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await expect(page.getByText('Tell us where you’re travelling from.').first()).toBeVisible();
  await expect(page.getByLabel('Travelling from')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Build itinerary', exact: false })).toHaveCount(0);
});

test('the leave-out step can be skipped', async ({ page }) => {
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByLabel('What should we leave out?').fill('Museums');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Build itinerary', exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Museums');
});
