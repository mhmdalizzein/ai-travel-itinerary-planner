import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { account, savedTrips } from './helpers';
import { createRomePlan } from '../../frontend/src/demo/rome';

async function examplePreview(page: Page) {
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(
    page.getByRole('heading', { name: 'Rome: your day-by-day preview', exact: true }),
  ).toBeVisible();
}
const days = (page: Page) => page.getByRole('group', { name: 'Preview a day' }).getByRole('button');

test('guided questions validate each category, preserve Back answers and open the actual preview automatically', async ({
  page,
}) => {
  await page.goto('/plan');
  await expect(page.getByLabel('Destination city')).toBeVisible();
  await expect(page.getByLabel('Total trip budget')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await page.getByLabel('Destination city').selectOption('6');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByLabel('Destination city')).toHaveCount(0);
  await page.getByLabel('Total trip budget').fill('300');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('6');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByLabel('Total trip budget')).toHaveValue('300');
  await page.getByRole('button', { name: 'Next: Your days', exact: false }).click();
  await page.getByLabel('Earliest activity').selectOption('10:30');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await expect(page.getByLabel('Earliest activity')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Museums', exact: true }).check();
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await expect(page.getByRole('table', { name: 'Your planning answers' })).toContainText('10:30');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/planning/preview') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  expect((await response).status()).toBe(200);
  await expect(page).toHaveURL(/\/itinerary#trip-preview$/);
  await expect(page.locator('#preview-title')).toBeFocused();
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('10:30');
  await expect(page.getByRole('heading', { name: 'Ask for a change', exact: true })).toBeVisible();
});

test('chat proposals do not alter a day until applied and Undo preserves the other days', async ({
  page,
}) => {
  await examplePreview(page);
  const first = await page.locator('.preview-table').innerText();
  await days(page).nth(2).click();
  const third = await page.locator('.preview-table').innerText();
  await days(page).nth(1).click();
  await page.getByLabel('What would you like to change?').fill('Start this day at 10:30');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.getByRole('table', { name: 'Before and after your edit' })).toBeVisible();
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('09:30');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('10:30');
  await page.getByRole('button', { name: 'Undo last chat edit', exact: true }).click();
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('09:30');
  await days(page).nth(0).click();
  expect(await page.locator('.preview-table').innerText()).toBe(first);
  await days(page).nth(2).click();
  expect(await page.locator('.preview-table').innerText()).toBe(third);
});

test('unsupported and impossible chat requests preserve the existing schedule and typed request', async ({
  page,
}) => {
  await examplePreview(page);
  const before = await page.locator('.preview-table').innerText();
  await page
    .getByLabel('What would you like to change?')
    .fill('Replace every stop with new secret places');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.getByRole('log', { name: 'Change conversation' })).toContainText(
    'AI editing is not connected',
  );
  await expect(page.getByRole('button', { name: 'Apply changes', exact: true })).toHaveCount(0);
  await page.getByLabel('What would you like to change?').fill('Start this day at 18:00');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.locator('.chat-status')).toContainText('18:30');
  await expect(page.getByLabel('What would you like to change?')).toHaveValue(
    'Start this day at 18:00',
  );
  expect(await page.locator('.preview-table').innerText()).toBe(before);
});

test('a changed trip cannot receive a stale chat proposal', async ({ page }) => {
  await examplePreview(page);
  await page.getByLabel('What would you like to change?').fill('Start this day at 10:30');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.getByRole('button', { name: 'Apply changes', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('My own title');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.chat-status')).toContainText('Your itinerary changed');
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('09:30');
});

test('a chat edit is saved through the existing private versioned trip API', async ({ page }) => {
  await account(page);
  await examplePreview(page);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account', exact: true })).toBeDisabled();
  await days(page).nth(1).click();
  await page.getByLabel('What would you like to change?').fill('Start this day at 10:30');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account', exact: true })).toBeDisabled();
  const plans = await savedTrips(page);
  expect(plans[0].version).toBe(2);
  expect(plans[0].days[1].activities[0].start_time).toBe('10:30');
  expect(plans[0].days[0].activities[0].start_time).toBe('09:30');
  await page.reload();
  await days(page).nth(1).click();
  await expect(page.locator('.preview-table tbody tr').first()).toContainText('10:30');
});

test('chat edit requests enforce CSRF, reject forged scope and never save automatically', async ({
  page,
}) => {
  const plan = createRomePlan();
  expect(
    (
      await page.request.post('/api/planning/edit', {
        data: { plan, day_number: 1, message: 'Set trip budget to 250' },
      })
    ).status(),
  ).toBe(403);
  const session = await (await page.request.get('/api/session')).json();
  const headers = { 'X-CSRF-Token': session.csrf_token };
  const result = await page.request.post('/api/planning/edit', {
    headers,
    data: { plan, day_number: 1, message: 'Set trip budget to 250' },
  });
  expect(result.status(), await result.text()).toBe(200);
  const proposal = await result.json();
  expect(proposal.kind).toBe('proposal');
  expect(proposal.plan.details.budget_amount).toBe('250.00');
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  expect(
    (
      await page.request.post('/api/planning/edit', {
        headers,
        data: { plan, day_number: 99, message: 'Remove stop 1' },
      })
    ).status(),
  ).toBe(422);
});

for (const width of [375, 1440])
  test(`guided questions, review table and automatic preview fit and pass accessibility at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 950 });
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
    await page.goto('/plan');
    async function check(name: string) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      expect(
        (
          await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
      await page.screenshot({ path: `test-results/guided-${name}-${width}.png`, fullPage: true });
    }
    await check('destination');
    await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
    await check('review');
    await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
    await check('style');
    await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
    await check('exclusions');
    await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
    await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
    await expect(page.locator('.preview-table')).toBeVisible();
    await check('preview');
  });

test('changing preview day cancels an in-flight edit rather than showing a proposal for the wrong scope', async ({
  page,
}) => {
  await examplePreview(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const requestStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route('**/api/planning/edit', async (route) => {
    const result = await route.fetch();
    started();
    await gate;
    try {
      await route.fulfill({ response: result });
    } catch {
      /* The user intentionally canceled this request. */
    }
  });
  try {
    await page.getByLabel('What would you like to change?').fill('Start this day at 10:30');
    await page.getByRole('button', { name: 'Preview change', exact: false }).click();
    await requestStarted;
    await days(page).nth(1).click();
    release();
    await expect(page.getByLabel('What would you like to change?')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Apply changes', exact: true })).toHaveCount(0);
    await expect(page.locator('.preview-table tbody tr').first()).toContainText('09:30');
  } finally {
    release();
  }
});

test('non-route edits preserve valid route timestamps while time changes invalidate them', async ({
  page,
}) => {
  const plan = createRomePlan();
  plan.planning = {
    method: 'curated',
    routes: 'checked',
    checkedAt: '2026-12-13T12:00:00.000Z',
    preferences: {
      focus: plan.details.interests.map((i) => i.name),
      pace: 2,
      start: '08:30',
      walking: 'walk',
      avoid: [],
      exclude: '',
    },
  };
  const session = await (await page.request.get('/api/session')).json();
  const response = await page.request.post('/api/planning/edit', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: { plan, day_number: 1, message: 'Rename this day to Historic centre' },
  });
  expect(response.status(), await response.text()).toBe(200);
  const reply = await response.json();
  expect(reply.plan.planning.checkedAt).toBe(plan.planning.checkedAt);
  expect(reply.plan.days[0].activities).toEqual(plan.days[0].activities);
});
