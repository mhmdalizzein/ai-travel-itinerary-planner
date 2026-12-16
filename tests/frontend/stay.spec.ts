import { test, expect } from './fixtures';
import { account, postTrip, savedTrips } from './helpers';
import { createRomePlan } from '../../frontend/src/demo/rome';

const TERMINI = {
  label: 'Termini, Piazza dei Cinquecento, Esquilino',
  latitude: 41.9016577,
  longitude: 12.5007858,
  source_url: 'https://www.openstreetmap.org/node/5216453777',
};

test('a hotel becomes the start and end of every day and is saved with the trip', async ({
  page,
}) => {
  const queries: string[] = [];
  // Only the third-party address lookup is replaced; PHP and Python build and save the trip.
  await page.route('**/api/stays/resolve', (route) => {
    const body = route.request().postDataJSON();
    queries.push(body.query);
    if (body.query === 'Termini')
      return route.fulfill({
        status: 422,
        json: {
          error: {
            message: 'Several places match. Pick the one you mean.',
            fields: { choice_1: TERMINI.label, choice_2: 'Termini, via Giolitti, Castro Pretorio' },
          },
        },
      });
    return route.fulfill({ json: { stay: TERMINI } });
  });
  await account(page);
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await page.getByLabel('Where are you staying?').fill('Termini');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  const choices = page.getByRole('group', { name: 'Matching places to stay' });
  await choices.getByRole('button', { name: TERMINI.label }).click();
  await expect(page.getByLabel('What should we leave out?')).toBeVisible();
  expect(queries).toEqual(['Termini', TERMINI.label]);
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await expect(page.locator('.answers-table')).toContainText(TERMINI.label);

  await page.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  await expect(page.locator('.preview-table')).toBeVisible();
  const first = page.locator('.preview-table tbody tr').first();
  await expect(first.locator('.preview-transfer')).toHaveText(
    /^\d+ min walk from Termini · estimate$/,
  );
  await expect(page.locator('.stay-return')).toHaveText(
    /^\d+ min walk back to Termini · estimate$/,
  );
  await expect(page.locator('.stay-marker')).toBeVisible();
  const route = page.getByRole('link', { name: /Walking route/ }).first();
  const href = new URL((await route.getAttribute('href'))!);
  expect(href.searchParams.get('origin')).toBe(`${TERMINI.latitude},${TERMINI.longitude}`);

  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeVisible();
  const [trip] = await savedTrips(page);
  expect(trip.planning?.preferences.stay).toEqual(TERMINI);
  const firstStop = trip.days[0].activities.find((a) => a.place)!;
  expect(firstStop.travel_minutes_before).toBeGreaterThan(0);
});

test('the server refuses malformed stays in lookups and saved trips', async ({ page }) => {
  await account(page);
  const { csrf_token } = await (await page.request.get('/api/session')).json();
  const lookup = await page.request.post('/api/stays/resolve', {
    headers: { 'X-CSRF-Token': csrf_token },
    data: { query: 'Hotel', destination_id: 'six' },
  });
  expect(lookup.status()).toBe(422);
  const planning = {
    method: 'curated',
    routes: 'estimated',
    preferences: {
      focus: ['History'],
      pace: 2,
      start: '09:30',
      walking: 'walk',
      avoid: [],
      exclude: '',
    },
  } as const;
  for (const stay of [
    { ...TERMINI, label: '<b>Termini</b>' },
    { ...TERMINI, latitude: 120 },
    { ...TERMINI, source_url: 'https://example.com/hotel' },
  ]) {
    const plan = {
      ...createRomePlan(),
      planning: { ...planning, preferences: { ...planning.preferences, stay } },
    };
    expect((await postTrip(page.request, plan)).status()).toBe(422);
  }
  const good = {
    ...createRomePlan(),
    planning: { ...planning, preferences: { ...planning.preferences, stay: TERMINI } },
  };
  expect((await postTrip(page.request, good)).status()).toBe(200);
  const [saved] = await savedTrips(page);
  expect(saved.planning?.preferences.stay).toEqual(TERMINI);
});

test('telling the chat where you are staying moves every day to start from the new hotel', async ({
  page,
}) => {
  await account(page);
  const plan = createRomePlan();
  const trip = {
    ...plan,
    planning: {
      method: 'curated',
      routes: 'estimated',
      preferences: {
        focus: ['History', 'Food', 'Walking'],
        pace: 2,
        start: '09:00',
        walking: 'walk',
        avoid: [],
        exclude: '',
      },
    },
  };
  expect((await postTrip(page.request, trip)).status()).toBe(200);
  await page.goto('/my-trips');
  await page.getByRole('button', { name: 'Open trip', exact: true }).first().click();
  const checklist = page.getByRole('region', { name: 'Before you go' });
  await expect(checklist).toContainText('Place to stay');

  await page.getByRole('button', { name: /I’m staying at/ }).click();
  await expect(page.getByLabel('What would you like to change?')).toHaveValue('I’m staying at ');
  // Several matches become a question instead of a guess.
  await page.getByLabel('What would you like to change?').fill("I'm staying at hotel");
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.locator('.trip-chat')).toContainText(
    'Which one do you mean? Hotel Diana, 36, Via Principe Amedeo; Hotel Artemide, 22, Via Nazionale',
  );

  await page.getByLabel('What would you like to change?').fill('I’m staying at Hotel Diana.');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  const proposal = page.getByLabel('Proposed itinerary changes');
  await expect(proposal).toContainText('Place to stay');
  await expect(proposal).toContainText('Hotel Diana, 36, Via Principe Amedeo');
  await expect(proposal).toContainText(
    /min walk \(estimate\), leave by \d\d:\d\d, starts \d\d:\d\d/,
  );
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(checklist).toContainText('Hotel Diana');
  await expect(page.locator('.preview-table')).toContainText('walk from Hotel Diana');
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  const saved = await (await page.request.get('/api/trips')).json();
  expect(JSON.stringify(saved)).toContain('Hotel Diana, 36, Via Principe Amedeo');
});
