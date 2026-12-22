import { test, expect } from './fixtures';
import { account, quickJourney } from './helpers';
import AxeBuilder from '@axe-core/playwright';

test('a trip kept offline opens without a connection and is removed on sign-out', async ({
  page,
  context,
}) => {
  await quickJourney(page);
  await account(page);
  await page.goto('/guides/rome-3');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill('2027-05-10');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  const keep = page.getByRole('button', { name: 'Keep offline' });
  await expect(keep).toHaveAttribute('aria-pressed', 'false');
  await keep.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'opens here without a connection' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kept offline' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The copy on the device is this trip.
  const title = await page.evaluate(
    () => JSON.parse(localStorage.getItem('itinerary.offline')!).plan.title,
  );
  expect(title).toBe('3 days in Rome');

  // The connection drops: the app checks in again (as on returning to the tab) and fails.
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toBeVisible();
  await expect(
    page.getByText(/This is the copy of “3 days in Rome” kept on this device/),
  ).toBeVisible();
  await expect(page.locator('.offline-trip tbody tr').first()).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('.offline-trip')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);

  // Back online: the full app returns.
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try to connect again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kept offline' })).toBeVisible();

  // Removing it, and signing out, both clear the copy from the device.
  await page.getByRole('button', { name: 'Kept offline' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'removed' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('itinerary.offline'))).toBeNull();
  await page.getByRole('button', { name: 'Keep offline' }).click();
  expect(await page.evaluate(() => localStorage.getItem('itinerary.offline'))).not.toBeNull();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Account' })
    .click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Sign out' });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('itinerary.offline')))
    .toBeNull();
});

test('the app can be installed: manifest, icons and an offline worker', async ({ page }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest).toMatchObject({
    short_name: 'Itinerary',
    display: 'standalone',
    start_url: './',
  });
  for (const icon of manifest.icons) {
    const response = await page.request.get(`/${icon.src}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/png');
  }
  const worker = await page.request.get('/sw.js');
  expect(worker.status()).toBe(200);
  expect(await worker.text()).toContain('startsWith(`${scope.pathname}api/`)');
});
