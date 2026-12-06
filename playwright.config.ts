import { defineConfig, devices, type Project } from '@playwright/test';
import { MOCK_DIRECT_URL, STOREFRONT_URL } from './support/env.ts';

const CI = Boolean(process.env.CI);
const desktop = { viewport: { width: 1440, height: 900 } };

/*
 * Two separate runs (scripts/run-tests.ts, `npm test`):
 *   main    chromium, firefox and mobile-chrome, in parallel
 *   serial  tests that change state every test shares (stock, prices, order status), one at a time
 * E2E_SERIAL=1 selects the serial run. Keeping them in separate runs means a bare `npx playwright test` can
 * never run a serial test next to the others, and the serial tests run even when a main test failed.
 */
const SERIAL = process.env.E2E_SERIAL === '1';

const main: Project[] = [
  // @mobile tests need a phone layout (filter drawer, sticky Add to bag), so only mobile-chrome runs them.
  { name: 'chromium', use: { ...devices['Desktop Chrome'], ...desktop }, grepInvert: /@serial|@mobile/ },
  // Firefox hit the 30 s test timeout under 6 local workers (BUGS.md BUG-008, BUG-009): at most 3 of its tests
  // run at once locally. CI runs 2 workers in all.
  {
    name: 'firefox',
    use: { ...devices['Desktop Firefox'], ...desktop },
    grepInvert: /@serial|@mobile/,
    ...(CI ? {} : { workers: 3 }),
  },
  { name: 'mobile-chrome', use: { ...devices['Pixel 7'] }, grep: /@smoke|@mobile/, grepInvert: /@serial/ },
];

const serial: Project[] = [
  {
    name: 'serial',
    use: { ...devices['Desktop Chrome'], ...desktop },
    grep: /@serial/,
    workers: 1,
    fullyParallel: false,
  },
];

export default defineConfig({
  testDir: 'tests',
  // Each run keeps its own traces and screenshots: a run empties its outputDir when it starts.
  outputDir: SERIAL ? 'test-results/serial' : 'test-results/main',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  // Used by a direct `npx playwright test`; scripts/run-tests.ts uses list + blob and merges afterwards.
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  globalSetup: './support/global-setup.ts',
  use: {
    baseURL: STOREFRONT_URL,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    reducedMotion: 'reduce',
    // Recording a trace for every test made Firefox time out under 6 local workers. To trace a local failure:
    // npm run test:main -- --trace=retain-on-failure (see NOTES.md, "Flaky tests seen").
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: SERIAL ? serial : main,
  webServer: [
    {
      command: 'npm run mock',
      url: `${MOCK_DIRECT_URL}/__test/health`,
      reuseExistingServer: !CI,
      timeout: 30_000,
    },
    {
      command: 'npm run storefront',
      // Not /api/health: it asks WordPress and caches the answer for 30 s, so it can report "down" for a
      // storefront that is running. robots.txt needs nothing but the storefront itself.
      url: `${STOREFRONT_URL}/robots.txt`,
      reuseExistingServer: !CI,
      // A cold `next build --webpack` takes a few minutes.
      timeout: 10 * 60_000,
      stdout: 'pipe',
    },
  ],
});
