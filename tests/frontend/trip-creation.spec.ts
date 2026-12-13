import { openManualFields } from './helpers';
import { account, savedTrips, postTrip } from './helpers';
import { test, expect, type Page } from '@playwright/test';
import { budgetGuide } from '../../frontend/src/trip-budget';
import { dayCount, validateTrip } from '../../frontend/src/trips';
import { detailsInput, romeDetails } from '../../frontend/src/demo/rome';
import catalog from '../../frontend/src/demo/catalog.json';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
async function start(page: Page) {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toBeVisible();
}
async function fill(page: Page) {
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Rome, Italy' });
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByLabel('Total trip budget').fill('200.50');
  for (const name of ['History', 'Food', 'Walking'])
    await page.getByRole('checkbox', { name, exact: true }).check();
}
async function review(page: Page) {
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await expect(page.getByTestId('review-budget')).toBeVisible();
}

test('the live outline and review agree without changing the entered decimal budget', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await expect(page.getByTestId('outline-city')).toHaveText('Rome, Italy');
  await expect(page.getByTestId('outline-dates')).toContainText('3 days');
  await expect(page.getByTestId('outline-budget')).toContainText(/EUR\s+200\.50/);
  await expect(page.getByTestId('outline-budget')).toContainText(/About EUR\s+66\.83 per day/);
  await expect(page.locator('.outline-interests li')).toHaveCount(3);
  await expect(page.getByLabel('Total trip budget')).toHaveValue('200.50');
  await review(page);
  await expect(page.getByTestId('review-budget')).toHaveText(/EUR\s+200\.50/);
  await expect(page.locator('.review-details')).toContainText(/About EUR\s+66\.83 per day/);
  await expect(page.locator('.review-interests li')).toHaveCount(3);
  await expect(page.locator('.trip-steps [aria-current="step"]')).toHaveText('2Review');
});

test('each review edit link focuses the right field and keeps the rest of the trip', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await review(page);
  for (const [link, field] of [
    ['Edit destination', 'destination_id'],
    ['Edit travel dates', 'start_date'],
    ['Edit budget', 'budget_amount'],
    ['Edit interests', 'interest_ids'],
  ]) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page.locator(`#${field}`)).toBeFocused();
    await expect(page.getByLabel('Total trip budget')).toHaveValue('200.50');
    await expect(page.getByLabel('End date', { exact: true })).toHaveValue('2027-04-14');
    await expect(page.getByRole('checkbox', { name: 'Walking', exact: true })).toBeChecked();
    await review(page);
  }
  await page.getByRole('link', { name: 'Edit budget', exact: true }).click();
  await page.getByLabel('Total trip budget').fill('180.50');
  await review(page);
  await expect(page.getByTestId('review-budget')).toHaveText(/EUR\s+180\.50/);
});

test('currency guidance, invalid yen, whole-yen rounding, and zero budgets stay consistent', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await page.getByLabel('Currency', { exact: true }).selectOption('JPY');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('200.50');
  await expect(page.getByLabel('Total trip budget')).toHaveAttribute('inputmode', 'numeric');
  await expect(page.locator('#budget-hint')).toContainText('whole amount');
  await expect(page.locator('#budget_amount-error')).toHaveText(
    'Use a whole number for Japanese yen.',
  );
  await expect(page.getByTestId('outline-budget')).toHaveText('Check your amount');
  await page.getByLabel('Total trip budget').fill('20000');
  await expect(page.getByTestId('outline-budget')).toContainText(/About JPY\s+6,667 per day/);
  await review(page);
  await expect(page.getByTestId('review-budget')).toHaveText(/JPY\s+20,000/);
  await page.getByRole('link', { name: 'Edit budget', exact: true }).click();
  await page.getByLabel('Currency', { exact: true }).selectOption('EUR');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('20000');
  await page.getByLabel('Total trip budget').fill('0');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-12');
  await review(page);
  await expect(page.getByTestId('review-budget')).toHaveText(/EUR\s+0\.00/);
  await expect(page.locator('.review-details')).toContainText('1 day');
});

test('calendar limits include both days and never silently change the chosen dates', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await page.getByLabel('Start date', { exact: true }).fill('2028-02-28');
  await page.getByLabel('End date', { exact: true }).fill('2028-03-01');
  await expect(page.getByLabel('End date', { exact: true })).toHaveAttribute('max', '2028-03-28');
  await expect(page.getByTestId('outline-dates')).toContainText('3 days');
  await page.getByLabel('End date', { exact: true }).fill('2028-03-29');
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await expect(page.locator('#end_date-error')).toHaveText('Choose a trip of 30 days or fewer.');
  await expect(page.getByTestId('outline-dates')).toHaveText('Check your dates');
  await expect(page.getByLabel('End date', { exact: true })).toHaveValue('2028-03-29');
  await page.getByLabel('End date', { exact: true }).fill('2028-03-28');
  await review(page);
  await expect(page.locator('.review-details')).toContainText('30 days');
  await page.getByRole('link', { name: 'Edit travel dates', exact: true }).click();
  await page.getByLabel('Start date', { exact: true }).fill('2028-03-31');
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await expect(page.locator('#end_date-error')).toContainText('on or after');
  await expect(page.getByLabel('End date', { exact: true })).toHaveValue('2028-03-28');
});

test('error links and blur validation are usable with the keyboard', async ({ page }) => {
  await start(page);
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.locator('.error-links a')).toHaveCount(5);
  await page
    .getByRole('link', { name: 'Choose at least one interest from the list.', exact: true })
    .click();
  await expect(page.getByRole('group', { name: 'Your interests', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(
    page.getByRole('group', { name: 'Your interests', exact: true }).getByRole('checkbox').first(),
  ).toBeChecked();
  await fill(page);
  await page.getByLabel('Total trip budget').fill('-1');
  await page.getByLabel('Currency', { exact: true }).focus();
  await expect(page.locator('#budget_amount-error')).toBeVisible();
  await page.getByLabel('Total trip budget').fill('200');
  await expect(page.locator('#budget_amount-error')).toHaveCount(0);
  await review(page);
});

test('using the sample and clearing details protect the draft and reset the outline', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Paris, France' });
  await openManualFields(page);
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Keep my details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Use the Rome example', exact: true }),
  ).toBeFocused();
  await expect(page.getByLabel('Destination city')).toHaveValue('5');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('200.50');
  await openManualFields(page);
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, use the example' }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('6');
  await expect(page.getByTestId('outline-budget')).toContainText(/EUR\s+200\.00/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Rome example filled in.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear details', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('200.00');
  await expect(page.getByText('Your trip details have been cleared.', { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Clear details', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear details', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Your trip details have been cleared.' }),
  ).toBeVisible();
  await expect(page.getByLabel('Destination city')).toBeFocused();
  await expect(page.getByTestId('outline-city')).toHaveText('Choose a city');
  await expect(page.getByTestId('outline-budget')).toHaveText('Set your budget');
  await expect(page.getByRole('checkbox', { name: 'Food', exact: true })).not.toBeChecked();
});

test('a custom trip remains available when the separate Rome sample is explored', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Tokyo, Japan' });
  await page.getByLabel('Currency', { exact: true }).selectOption('JPY');
  await page.getByLabel('Total trip budget').fill('20000');
  await review(page);
  await expect(page.getByRole('heading', { name: 'Review trip details' })).toBeVisible();
  await expect(page.locator('.review-alternative')).toContainText(
    'outline will be kept separately',
  );
  await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
  await nav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Continue details', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review trip details' })).toBeVisible();
  await expect(page.getByTestId('review-budget')).toHaveText(/JPY\s+20,000/);
});

test('review protects an open itinerary with unsaved changes before replacing it', async ({
  page,
}) => {
  await start(page);
  await fill(page);
  await review(page);
  await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toBeVisible();
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Edit this day', exact: true }).click();
  await page.getByRole('button', { name: 'Replace with coffee', exact: true }).click();
  await nav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Review trip details', exact: true }).click();
  await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open Rome example', exact: true })).toBeFocused();
  await nav(page).getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+162\.00/);
  await nav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Review trip details', exact: true }).click();
  await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Replace itinerary', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
});

test('form, outline, review, and edit focus fit mobile, tablet, and desktop widths', async ({
  page,
}) => {
  async function screenshot(name: string) {
    await page.locator('#main-content').focus();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/trip-creation/${name}.png`, fullPage: true });
  }
  await start(page);
  await screenshot('empty-desktop');
  await fill(page);
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: width < 800 ? 812 : 1000 });
    await expect(page.locator('.trip-outline')).toHaveJSProperty('open', width > 800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width <= 800) {
      await page.locator('.trip-outline > summary').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('outline-budget')).toBeVisible();
      await page.locator('.trip-outline > summary').click();
    }
    if (width === 1440 || width === 375) await screenshot(`details-${width}`);
    if (width === 375) {
      const field = await page.getByLabel('Destination city').boundingBox();
      expect(field!.y + field!.height).toBeLessThanOrEqual(812);
    }
    await review(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 1440 || width === 375) await screenshot(`review-${width}`);
    await page.getByRole('link', { name: 'Edit budget', exact: true }).click();
    await expect(page.getByLabel('Total trip budget')).toBeFocused();
  }
});

test('budget guides round display amounts without accepting invalid values', () => {
  expect(budgetGuide('200.50', { code: 'EUR', minor_units: 2 }, 3)).toEqual({
    total: expect.stringMatching(/EUR\s+200\.50/),
    daily: expect.stringMatching(/EUR\s+66\.83/),
  });
  expect(budgetGuide('20000', { code: 'JPY', minor_units: 0 }, 3)?.daily).toMatch(/JPY\s+6,667/);
  expect(budgetGuide('0', { code: 'EUR' }, 1)?.daily).toMatch(/EUR\s+0\.00/);
  expect(budgetGuide('200.50', { code: 'JPY' }, 3)).toBeNull();
  expect(budgetGuide('-1', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('1e3', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('100000000', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('200', { code: 'EUR' }, null)?.daily).toBeNull();
});

test('trip calendar validation stays exact across leap years, DST, and the 30-day limit', () => {
  expect(dayCount('2028-02-28', '2028-03-01')).toBe(3);
  expect(dayCount('2027-03-27', '2027-03-29')).toBe(3);
  expect(dayCount('2027-02-29', '2027-03-01')).toBeNull();
  expect(dayCount('2027-04-14', '2027-04-12')).toBeNull();
  const input = detailsInput(romeDetails());
  expect(validateTrip({ ...input, end_date: '2027-05-11' }, catalog)).toEqual({});
  expect(validateTrip({ ...input, end_date: '2027-05-12' }, catalog).end_date).toContain('30 days');
});
