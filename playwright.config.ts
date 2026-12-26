import { defineConfig, devices } from '@playwright/test';

// The stack (database, API and web) is started by `make e2e`, not by Playwright.
const baseURL = process.env.LIBOX_E2E_URL;
if (!baseURL) {
  throw new Error('LIBOX_E2E_URL is not set. Run the scenario with `make e2e`.');
}

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  // One database, one story: the tests run in order and never in parallel.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list']],
  use: {
    baseURL,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
