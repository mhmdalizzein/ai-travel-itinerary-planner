import { readFile } from 'node:fs/promises';
import { createRomePlan } from '../../frontend/src/demo/rome';
import { planCalendar } from '../../frontend/src/planner/calendar';
import { test, expect } from './fixtures';

test('Add to calendar exports every stop in the destination time zone', async ({ page }) => {
  await page.goto('/example');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Add to calendar', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('rome-itinerary.ics');
  const ics = await readFile((await file.path())!, 'utf8');
  expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10);
  expect(ics).toContain('DTSTART;TZID=Europe/Rome:20270412T090000');
  expect(ics).toContain('SUMMARY:Museum visit');
  expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  await expect(page.getByRole('status').filter({ hasText: 'Calendar file' })).toBeVisible();
});

test('print shows the whole trip and hides the screen-only workspace', async ({ page }) => {
  await page.goto('/example');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-itinerary')).toBeVisible();
  await expect(page.locator('.print-day')).toHaveCount(3);
  await expect(page.locator('.print-itinerary')).toContainText('A slower final day');
  for (const hidden of ['.site-header', '.trip-chat', '.trip-tools', '.itinerary-preview'])
    await expect(page.locator(hidden)).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.print-itinerary')).toBeHidden();
});

test('Share copies a readable itinerary on desktop', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/example');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Itinerary copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Three days in Rome');
  expect(copied).toContain('Museum visit');
});

test('idea chips add phrases to written answers without replacing them', async ({ page }) => {
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change interests', exact: true }).click();
  const interests = page.getByLabel('Your interests', { exact: true });
  await expect(interests).toHaveValue('History, local food, walking');
  const ideas = page.getByRole('group', { name: 'Interest ideas' });
  await expect(ideas.getByRole('button', { name: '+ History' })).toHaveCount(0);
  await ideas.getByRole('button', { name: '+ Markets' }).click();
  await expect(interests).toHaveValue('History, local food, walking, markets');
  await expect(ideas.getByRole('button', { name: '+ Markets' })).toHaveCount(0);
});

test('change chat suggestions fill the request box', async ({ page }) => {
  await page.goto('/example');
  await page.getByRole('button', { name: 'Less walking', exact: true }).click();
  await expect(page.getByLabel('What would you like to change?')).toHaveValue('Less walking');
  await expect(page.getByLabel('What would you like to change?')).toBeFocused();
});

test('calendar lines fold within 75 bytes without splitting accented characters', () => {
  const plan = createRomePlan();
  plan.days[0].activities[0].title = 'Visite guidée — Église Saint-Étienne et ses fresques '.repeat(
    4,
  );
  const ics = planCalendar(plan);
  const lines = ics.split('\r\n');
  expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  const unfolded = ics.replace(/\r\n /g, '');
  expect(unfolded).toContain(
    `SUMMARY:${'Visite guidée — Église Saint-Étienne et ses fresques '.repeat(4)}`,
  );
});
