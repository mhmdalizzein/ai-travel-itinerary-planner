import { test, expect } from './fixtures';
import { account, postTrip, savedTrips } from './helpers';
import { createRomePlan } from '../../frontend/src/demo/rome';

const TERMINI = {
  label: 'Termini, Piazza dei Cinquecento, Esquilino',
  latitude: 41.9016577,
  longitude: 12.5007858,
  source_url: 'https://www.openstreetmap.org/node/5216453777',
};

test('the hotel chosen for the budget becomes the start and end of every day and is saved', async ({
  page,
}) => {
  // The planner no longer asks where you stay: the server picks a hotel for the budget.
  // Here the server's answer is given that hotel (the test servers never search the map).
  await page.route('**/api/planning/preview', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.plan.planning.preferences.stay = TERMINI;
    for (const day of body.plan.days) {
      if (day.activities[0]?.place) day.activities[0].travel_minutes_before = 10;
    }
    return route.fulfill({ response, json: body });
  });
  await account(page);
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change daily style', exact: true }).click();
  await expect(page.getByLabel('Where are you staying?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await expect(page.locator('.answers-table')).not.toContainText('Staying at');

  await page.getByRole('button', { name: 'Build itinerary', exact: true }).click();
  await expect(page.locator('.preview-table')).toBeVisible();
  const first = page.locator('.preview-table tbody tr').first();
  await expect(first.locator('.preview-transfer')).toHaveText(
    /^\d+ min walk from Termini · estimate · [\d.]+ k?m · Directions ↗$/,
  );
  await expect(page.locator('.stay-return')).toHaveText(
    /^\d+ min walk back to Termini · estimate$/,
  );
  await expect(page.locator('.stay-marker')).toBeVisible();
  const route = page.getByRole('link', { name: /Walking route/ }).first();
  const href = new URL((await route.getAttribute('href'))!);
  expect(href.searchParams.get('origin')).toBe(`${TERMINI.latitude},${TERMINI.longitude}`);

  // Lock the first stop, then keep its time too; both survive saving.
  const firstTitle = (await first.locator('.preview-stop-name strong').textContent())!;
  await first.getByRole('button', { name: `Lock ${firstTitle}` }).click();
  await expect(first.locator('.lock-control')).toContainText('Locked · time can change');
  await first.getByRole('button', { name: 'Keep the time too' }).click();
  await expect(first.locator('.lock-control')).toContainText(/Locked at \d\d:\d\d/);

  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeVisible();
  const [trip] = await savedTrips(page);
  expect(trip.planning?.preferences.stay).toEqual(TERMINI);
  expect(Object.values(trip.planning?.preferences.locks ?? {})).toEqual(['time']);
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
