import { expect, test } from './fixtures';
import { account, testPassword } from './helpers';
import { createRomePlan, romeDetails } from '../../frontend/src/demo/rome';
import { createEmptyPlan } from '../../frontend/src/planner/model';
import catalog from '../../frontend/src/demo/catalog.json';

test('the account page welcomes the traveller and settings change picture, name and password and delete the account', async ({
  page,
}) => {
  test.setTimeout(90000);
  const { email } = await account(page);
  await page.goto('/account');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Welcome back, Regression' }),
  ).toBeVisible();
  // No picture yet: the header shows the default picture where "Account" was.
  const headerLink = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', {
    name: 'Account',
  });
  await expect(headerLink.locator('svg.avatar-default')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where to next?' })).toBeVisible();
  await page.screenshot({ path: 'test-results/account-welcome.png', fullPage: true });

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/account\/settings$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  // A picture is cut square in the browser, saved, and shown in the header.
  await page
    .getByLabel('Profile picture')
    .setInputFiles('frontend/public/images/destinations/beirut-small.webp');
  await expect(page.getByText('Picture saved.')).toBeVisible();
  await expect(headerLink.locator('img.avatar')).toHaveAttribute(
    'src',
    /\/api\/account\/avatar\?v=\d+/,
  );
  expect(
    await headerLink.locator('img.avatar').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBe(320);

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Layla Haddad');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name saved.')).toBeVisible();

  // A wrong current password is refused next to its field; the right one changes it.
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByLabel('Current password').fill('not-my-password');
  await page.getByLabel('New password', { exact: true }).fill('A-new-travel-phrase-2027');
  await page.getByLabel('Confirm new password').fill('A-new-travel-phrase-2027');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('This is not your current password.')).toBeVisible();
  await page.getByLabel('Current password').fill(testPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText(/Password changed\./)).toBeVisible();
  await page.screenshot({ path: 'test-results/account-settings.png', fullPage: true });

  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome back, Layla' })).toBeVisible();

  // Deleting needs the email typed exactly, then the account is gone.
  await page.goto('/account/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Type your email address to confirm').fill('someone@else.test');
  await dialog.getByRole('button', { name: 'Delete forever' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Type your email address exactly');
  await dialog.getByLabel('Type your email address to confirm').fill(email);
  await dialog.getByRole('button', { name: 'Delete forever' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Sign in' }),
  ).toBeVisible();
  const session = await (await page.request.get('/api/session')).json();
  expect(session.user).toBeNull();
});

test('the next trip shows which day of the trip it is on a day route, and stats count saved trips', async ({
  page,
}) => {
  const { csrf_token } = await account(page);
  // Calendar days from the local today, so a clock change cannot shift a date.
  const [y, m, d] = new Date().toLocaleDateString('en-CA').split('-').map(Number);
  const day = (offset: number) =>
    new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
  const plan = createRomePlan();
  plan.details = { ...plan.details, start_date: day(-1), end_date: day(1) };
  plan.days.forEach((d, index) => (d.day_date = day(index - 1)));
  const saved = await page.request.post('/api/trips/save', {
    headers: { 'X-CSRF-Token': csrf_token },
    data: { plan, expected_version: null },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  // A finished trip and a later one, so the map and passport have more than one place.
  for (const [city, from, to] of [
    ['Paris', -60, -58],
    ['Beirut', 40, 41],
  ] as const) {
    const other = createEmptyPlan({
      ...romeDetails(),
      destination: catalog.destinations.find((d) => d.city_name === city)!,
      start_date: day(from),
      end_date: day(to),
      day_count: to - from + 1,
    });
    const response = await page.request.post('/api/trips/save', {
      headers: { 'X-CSRF-Token': csrf_token },
      data: { plan: other, expected_version: null },
    });
    expect(response.status(), await response.text()).toBe(200);
  }
  await page.goto('/account');
  const next = page.getByRole('article', { name: plan.title });
  await expect(page.getByRole('region', { name: 'Your trips' }).getByRole('button')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /Paris trip.*Completed/ })).toBeVisible();
  await expect(next.getByText('Happening now')).toBeVisible();
  await expect(next.locator('.account-next-count')).toHaveText('Day 2of 3');
  await expect(next.getByRole('progressbar', { name: 'Trip progress' })).toHaveAttribute(
    'aria-valuenow',
    '2',
  );
  await expect(next.locator('img')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Your trips' })).toContainText('3 itineraries built');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: 'test-results/account-next.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/account-next-phone.png', fullPage: true });
});
