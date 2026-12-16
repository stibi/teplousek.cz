import { defineConfig, devices } from '@playwright/test';

// End-to-end tests (e2e/). How to run them: README.md, section "End-to-end testy".
//
// The app formats times in the local time zone. Tests compute expected times with the
// app's own functions in Node, so Node and the browser must agree on the zone.
process.env.TZ = 'Europe/Prague';

const CI = !!process.env.CI;
// WebKit (iOS Safari) needs system libraries that the dev VM lacks; CI installs them.
const WEBKIT = CI || process.env.E2E_WEBKIT === '1';

// Unusual ports, so the tests never talk to a dev server someone already runs
// (astro dev defaults to 4321, wrangler dev to 8787).
const PREVIEW_PORT = 4399;
const GATE_PORT = 8899;

const site = {
  baseURL: `http://127.0.0.1:${PREVIEW_PORT}`,
  locale: 'cs-CZ',
  timezoneId: 'Europe/Prague',
};

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // The site as astro preview serves dist/ (no Worker in front).
    { name: 'phone-chromium', testIgnore: 'gate.e2e.ts', use: { ...devices['Pixel 7'], ...site } },
    ...(WEBKIT
      ? [{ name: 'phone-webkit', testIgnore: 'gate.e2e.ts', use: { ...devices['iPhone 15'], ...site } }]
      : []),
    { name: 'desktop-chromium', testIgnore: 'gate.e2e.ts', use: { ...devices['Desktop Chrome'], ...site } },
    // The consent gate in front of the site, as wrangler dev runs the Worker.
    {
      name: 'gate',
      testMatch: 'gate.e2e.ts',
      use: { ...devices['Pixel 7'], ...site, baseURL: `http://127.0.0.1:${GATE_PORT}` },
    },
  ],
  // Both serve the built dist/: `pnpm test:e2e` builds it first.
  webServer: [
    {
      // --ignore-lock keeps the server in the foreground (Astro backgrounds preview when
      // it detects an AI agent, and Playwright then cannot stop it) and skips its lock file.
      command: `node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port ${PREVIEW_PORT}`,
      url: `http://127.0.0.1:${PREVIEW_PORT}/`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      // ACCESS_MODE pinned to "testing": the test covers the consent flow, whatever mode
      // wrangler.jsonc currently deploys.
      command: `node_modules/.bin/wrangler dev --ip 127.0.0.1 --port ${GATE_PORT} --var ACCESS_MODE:testing`,
      url: `http://127.0.0.1:${GATE_PORT}/robots.txt`,
      reuseExistingServer: !CI,
      timeout: 120_000,
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
  ],
});
