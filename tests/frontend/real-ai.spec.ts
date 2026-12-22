// Controlled job responses test the UI; no paid AI provider is called in browser CI.
import { test, expect } from './fixtures';
import { type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { account, savedTrips, savedNow } from './helpers';
import type { Plan } from '../../frontend/src/planner/model';
const id = 'a'.repeat(48);
const interests = 'History and quiet local streets, not a packed checklist';
async function fill(page: Page, navigate = true) {
  if (navigate) await page.goto('/plan');
  await page.getByLabel('Destination city').fill('Rome, Italy');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests' }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByLabel('Your interests', { exact: true }).fill(interests);
  await page.getByRole('button', { name: 'Next: Your days' }).click();
  await page
    .getByLabel('How would you like your days to feel?')
    .fill('Relaxed, with two main sights and coffee breaks');
  await page.getByRole('button', { name: 'Next: Things to skip' }).click();
  await page.getByLabel('What should we leave out?').fill('shopping malls');
  await page.getByRole('button', { name: 'Next: Review' }).click();
}
async function mockBuild(page: Page, states: string[] = ['running', 'succeeded']) {
  await page.route('**/api/planning/status', (r) =>
    r.fulfill({
      json: { live_generation: true, training: false, provider: 'gemini', free_only: true },
    }),
  );
  let plan: Plan | undefined;
  let polls = 0;
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/api/planning/jobs', async (r) => {
    const body = r.request().postDataJSON();
    submissions.push(body);
    const response = await page.request.post('/api/planning/preview', {
      headers: { 'X-CSRF-Token': r.request().headers()['x-csrf-token'] ?? '' },
      data: { details: body.details, preferences: body.preferences },
    });
    expect(response.status()).toBe(200);
    plan = (await response.json()).plan;
    plan!.planning!.method = 'ai';
    plan!.planning!.routes = 'checked';
    plan!.planning!.checkedAt = new Date().toISOString();
    for (const day of plan!.days)
      for (const stop of day.activities) {
        stop.origin = 'ai';
        stop.notes += '\nAI suggestion: Fits your written history interest.';
      }
    await r.fulfill({ status: 202, json: { job_id: id } });
  });
  await page.route('**/api/planning/job?id=*', (r) => {
    const state = states[Math.min(polls++, states.length - 1)];
    return r.fulfill({
      json: {
        status: state,
        stage: 'Checking walking routes',
        ...(state === 'succeeded' ? { result: { plan } } : {}),
        ...(state === 'failed'
          ? { error: { message: "Gemini's free quota is reached. Keep billing disabled." } }
          : {}),
      },
    });
  });
  return { submissions, getPlan: () => plan };
}
test('AI builds send written answers, show progress, open preview and save privately', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 950 });
  const mocked = await mockBuild(page, ['running', 'running', 'running', 'succeeded']);
  await account(page);
  await fill(page);
  await expect(page.locator('.preview-boundary')).toContainText('AI uses your written answers');
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(page.getByRole('status')).toContainText('Checking walking routes');
  await expect(page.getByRole('button', { name: 'Cancel building' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
      .violations,
  ).toEqual([]);
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
  expect(mocked.submissions[0].kind).toBe('generate');
  expect((mocked.submissions[0].preferences as { interests_text: string }).interests_text).toBe(
    interests,
  );
  await savedNow(page);
  expect((await savedTrips(page))[0].planning?.method).toBe('ai');
  const checked = execFileSync('php', ['tests/backend/ai-jobs.php'], {
    cwd: process.cwd(),
    input: JSON.stringify(mocked.getPlan()),
    encoding: 'utf8',
  });
  expect(checked).toContain('ownership');
  await page.reload();
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
});
test('AI failure preserves the previous trip and written answers', async ({ page }) => {
  await mockBuild(page, ['failed']);
  await account(page);
  await page.goto('/example');
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plan a trip', exact: true })
    .click();
  await fill(page, false);
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  // The open trip asks first only while its last change is still being saved.
  const replace = page.getByRole('dialog', { name: 'Replace the open itinerary?' });
  await expect(replace.or(page.getByRole('alert'))).toBeVisible();
  if (await replace.isVisible())
    await replace.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('free quota');
  await expect(page.locator('.answers-table')).toContainText(interests);
  await page.getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
});
test('Cancel building works outside the disabled form and preserves the answers', async ({
  page,
}) => {
  await mockBuild(page, ['running']);
  let cancelled = false;
  await page.route('**/api/planning/cancel', (r) => {
    cancelled = true;
    return r.fulfill({ json: { cancelled: true } });
  });
  await fill(page);
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await page.getByRole('button', { name: 'Cancel building' }).click();
  await expect.poll(() => cancelled).toBe(true);
  await expect(page.getByRole('alert')).toContainText('cancelled');
  await expect(page.locator('.answers-table')).toContainText(interests);
  await expect(page.getByRole('button', { name: 'Build itinerary', exact: false })).toBeEnabled();
});
test('natural language AI proposals open the resolved day and retain Apply and Undo', async ({
  page,
}) => {
  await page.route('**/api/planning/edit-status', (r) => r.fulfill({ json: { mode: 'ai' } }));
  await mockBuild(page);
  await fill(page);
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
  let original: Plan | undefined;
  await page.route('**/api/planning/jobs', (r) => {
    const body = r.request().postDataJSON();
    original = body.plan;
    expect(body.kind).toBe('edit');
    expect(body.message).toContain('اليوم الثاني');
    return r.fulfill({ status: 202, json: { job_id: id } });
  });
  await page.route('**/api/planning/job?id=*', (r) => {
    const plan = structuredClone(original!);
    plan.days[1].day_title = 'History and a quiet afternoon';
    return r.fulfill({
      json: {
        status: 'succeeded',
        stage: 'Ready',
        result: {
          kind: 'proposal',
          plan,
          mode: 'ai',
          day_number: 2,
          message: 'Review changes for day 2.',
          changes: [
            {
              label: 'Day title',
              before: original!.days[1].day_title,
              after: plan.days[1].day_title,
            },
          ],
        },
      },
    });
  });
  await expect(page.locator('.editor-mode')).toContainText('AI editor');
  await page
    .getByLabel('What would you like to change?')
    .fill('خلّي اليوم الثاني تاريخ وبعد الظهر راحة');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'Review changes for day 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'History and a quiet afternoon', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Undo last chat edit' }).click();
  await expect(
    page.getByRole('heading', { name: 'History and a quiet afternoon', exact: true }),
  ).toHaveCount(0);
});
test('AI job endpoints reject CSRF, unknown sessions and unconfigured paid calls', async ({
  page,
  browser,
}) => {
  await page.goto('/plan');
  expect((await page.request.post('/api/planning/jobs', { data: {} })).status()).toBe(403);
  const other = await browser.newContext();
  try {
    expect(
      (await other.request.get('http://127.0.0.1:5175/api/planning/job?id=' + id)).status(),
    ).toBe(404);
  } finally {
    await other.close();
  }
  const session = await (await page.request.get('/api/session')).json();
  const response = await page.request.post('/api/planning/jobs', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: {
      kind: 'generate',
      request_id: crypto.randomUUID(),
      details: {
        destination_id: 6,
        start_date: '2027-04-12',
        end_date: '2027-04-14',
        budget_amount: '400.00',
        currency_code: 'EUR',
        interest_ids: [1],
      },
      preferences: {
        focus: ['History'],
        pace: 2,
        start: '09:30',
        walking: 'walk',
        avoid: [],
        exclude: '',
      },
    },
  });
  expect(response.status()).toBe(503);
  expect((await response.json()).error.message).toContain('not configured');
});
