import { defineConfig, devices } from '@playwright/test';
import { MOCK_DIRECT_URL, STOREFRONT_URL } from './support/env.ts';

const CI = Boolean(process.env.CI);
const desktop = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  globalSetup: './support/global-setup.ts',
  use: {
    baseURL: STOREFRONT_URL,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    reducedMotion: 'reduce',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // @mobile tests need a phone layout (filter drawer, sticky Add to bag), so only mobile-chrome runs them.
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...desktop }, grepInvert: /@serial|@mobile/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], ...desktop }, grepInvert: /@serial|@mobile/ },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
      grep: /@smoke|@mobile/,
      grepInvert: /@serial/,
    },
    {
      // Tests that change shared mock state (stock, prices, order status, rate limits) run here, one at a
      // time, after everything else.
      name: 'serial',
      use: { ...devices['Desktop Chrome'], ...desktop },
      grep: /@serial/,
      workers: 1,
      fullyParallel: false,
      dependencies: ['chromium', 'firefox', 'mobile-chrome'],
    },
  ],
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
