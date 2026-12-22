import { test as base, expect } from '@playwright/test';
import catalog from '../../frontend/src/demo/catalog.json';
import { cityLabel } from '../../frontend/src/trips';
// Browser regression fixtures replace only third-party discovery. PHP, Python,
// CSRF, account ownership and database saves still run. Live providers are tested
// separately with MockTransport and one bounded manual Granada verification.
export const test = base.extend({
  page: async ({ page }, use) => {
    // Entrance animations fade text in; checks run on the finished page.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Weather comes from a live provider; tests that need it fulfil their own data.
    await page.route('**/api/weather?*', (route) =>
      route.fulfill({ status: 503, json: { error: { message: 'Weather is unavailable.' } } }),
    );
    // City and sight photos come from Wikimedia; tests stay offline and see the plain banner.
    await page.route(
      /^https:\/\/(en\.wikivoyage|en\.wikipedia|commons\.wikimedia)\.org\//,
      (route) => route.fulfill({ status: 503, body: '' }),
    );
    // Guide photos are Wikimedia thumbnails; tests get a bundled photo instead.
    await page.route(
      /^https:\/\/(upload\.wikimedia\.org\/|commons\.wikimedia\.org\/wiki\/Special:FilePath\/)/,
      (route) => route.fulfill({ path: 'frontend/public/images/destinations/beirut-small.webp' }),
    );
    // The hotel list comes from Google Hotels; tests that need it fulfil their own.
    await page.route('**/api/hotels/browse', (route) =>
      route.fulfill({
        status: 503,
        json: { error: { message: 'Hotel prices could not be checked just now.' } },
      }),
    );
    // Hotel picks come from OpenStreetMap; tests that need them fulfil their own.
    await page.route('**/api/hotels/pick', (route) =>
      route.fulfill({
        status: 503,
        json: { error: { message: 'Hotel suggestions are unavailable right now.' } },
      }),
    );
    await page.route('**/api/destinations/resolve', async (route) => {
      const query = String(route.request().postDataJSON().query ?? '').toLowerCase();
      const city = catalog.destinations.find((c) =>
        [
          c.city_name.toLowerCase(),
          cityLabel(c).toLowerCase(),
          `${c.city_name}, ${c.country_code}`.toLowerCase(),
        ].includes(query),
      );
      if (city) await route.fulfill({ json: { destination: city } });
      else
        await route.fulfill({
          status: 422,
          json: {
            error: { message: 'Add the city, region and country to identify this destination.' },
          },
        });
    });
    await page.route('**/api/planning/discover', async (route) => {
      const body = route.request().postDataJSON();
      if (!catalog.destinations.some((c) => c.destination_id === body.details?.destination_id)) {
        await route.fulfill({
          status: 503,
          json: { error: { message: 'The test place source has no matching records.' } },
        });
        return;
      }
      const response = await page.request.post('/api/planning/preview', {
        data: body,
        headers: { 'X-CSRF-Token': route.request().headers()['x-csrf-token'] ?? '' },
      });
      await route.fulfill({
        status: response.status(),
        contentType: 'application/json',
        body: await response.text(),
      });
    });
    await use(page);
  },
});
export { expect };
