import { test, expect } from './fixtures';
import { quickJourney } from './helpers';
import AxeBuilder from '@axe-core/playwright';
import type { Plan } from '../../frontend/src/planner/model';

test('a chat change says what it does to the budget and offers a cheaper day', async ({ page }) => {
  await quickJourney(page);
  await page.goto('/guides/rome-3');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill('2027-05-10');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  // The planner's answer is fixed here: day 1's first paid stop costs USD 100 more.
  // The Rome guide has about USD 272 of known costs against a USD 330 budget.
  const asked: string[] = [];
  await page.route('**/api/planning/edit', async (route) => {
    const body = route.request().postDataJSON() as { plan: Plan; message: string };
    asked.push(body.message);
    if (asked.length > 1) {
      await route.fulfill({
        json: { kind: 'clarification', message: 'Which stop should change?', mode: 'guided' },
      });
      return;
    }
    const plan = structuredClone(body.plan);
    const stop = plan.days[0].activities.find((a) =>
      a.costs.some((c) => c.estimated_amount && Number(c.estimated_amount) > 0),
    )!;
    const cost = stop.costs.find((c) => c.estimated_amount && Number(c.estimated_amount) > 0)!;
    cost.estimated_amount = (Number(cost.estimated_amount) + 100).toFixed(2);
    await route.fulfill({
      json: {
        kind: 'proposal',
        plan,
        changes: [{ label: stop.title, before: 'Standard entry', after: 'Guided tour' }],
        message: 'Here is the guided tour.',
        mode: 'guided',
        day_number: 1,
      },
    });
  });

  await page.locator('#trip-edit-request').fill('Book the guided tour instead');
  await page.getByRole('button', { name: /Preview change/ }).click();
  const proposal = page.getByLabel('Proposed itinerary changes');
  await expect(
    proposal.getByText(
      'This adds about USD 100.00 and puts the trip about USD 41.73 over your USD 330.00 budget.',
    ),
  ).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('.edit-proposal')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);

  // After applying, the cheaper option keeps the change and saves on the priciest other day.
  await proposal.getByRole('button', { name: 'Apply changes' }).click();
  await expect(page.getByText('The trip is now about USD 41.73 over your budget.')).toBeVisible();
  await page.getByRole('button', { name: 'Make day 2 cheaper to make up for it' }).click();
  await expect
    .poll(() => asked)
    .toEqual(['Book the guided tour instead', 'Make day 2 cheaper with free places']);

  // The Costs page offers the same.
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: /Costs|Budget/ })
    .click();
  await expect(page.locator('.budget-notice.warning')).toContainText(
    'Known costs are USD 41.73 over budget',
  );
  await page.getByRole('link', { name: 'Make day 1 cheaper ↓' }).click();
  await expect(page).toHaveURL(/\/itinerary\?day=1#trip-chat$/);
  await expect(page.locator('#trip-edit-request')).toHaveValue(
    'Make day 1 cheaper with free places',
  );
});
