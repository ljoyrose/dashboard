// @ts-check
require('./tests/support/date-shift');
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.PORT || 4173);
// LIVE (tests/support/site.js): LIVE_URL lets the live checks follow the site when it moves (GitHub Pages today, Cloudflare after cutover).
const { BASE, LIVE } = require('./tests/support/site');
const LOCAL = `http://127.0.0.1:${PORT}${BASE}`;
// CI lanes (tests.yml, pages.yml): the click-crawl spec is about half the suite's test time, so it runs in its own shards.
// PW_LANE=crawl runs only it; PW_LANE=rest runs everything else; unset (local runs) runs everything. Same regex both ways,
// so every test is in exactly one lane.
const CRAWL = /cdhub-crawl\.spec\.js$/;
const LANE = process.env.PW_LANE || '';
const laneFilter = LANE === 'crawl' ? { testMatch: CRAWL } : LANE === 'rest' ? { testIgnore: CRAWL } : {};
// 20 Dec 2026: the rest lane is split by measured time, whole files per part (PW_PART=k/N; tests/support/lanes.js), not by
// Playwright's --shard (test count in file order put the long files together). Unset: the whole lane, as before.
const lanes = require('./tests/support/lanes');
const PART = LANE === 'rest' ? lanes.parsePart(process.env.PW_PART) : null;
const partFiles = PART ? lanes.restPart(PART.k, PART.n) : null;
const restPart = (dir) => (partFiles ? { testMatch: lanes.matchFor(dir, partFiles) } : {});

module.exports = defineConfig({
  testDir: './tests',
  // Not a typo: the main suite is the "mocked" folder. The optional live check sits apart.
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  // 21 Dec 2026: 2 on CI, the known-good setting. 4 (20 Dec, #1555) failed the fold check on Dogs both tries on the first
  // publish run, so nothing was published. Any other number is tried off the main line first, over several runs.
  workers: process.env.CI ? 2 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-GB',
    timezoneId: 'Europe/London',
  },
  projects: [
    {
      // Everything here uses the pretend Google sign-in and pretend Drive. No internet needed.
      name: 'mocked',
      testDir: './tests/mocked',
      ...laneFilter,
      ...restPart('mocked'),
      // Service workers are off in the suite so every test starts clean; pwa.spec.js switches them on itself.
      use: { ...devices['Desktop Chrome'], baseURL: LOCAL, serviceWorkers: 'block' },
    },
    {
      // Small phone-sized check (about 390 x 844, like a Pixel). Same pretend Google and Drive. Not a copy of the desktop suite.
      name: 'phone',
      testDir: './tests/phone',
      ...restPart('phone'),
      use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 }, baseURL: LOCAL, serviceWorkers: 'block' },
    },
    {
      // Optional. Only opens the three real web addresses, signed out. Skipped unless LIVE_SMOKE=1.
      name: 'live-smoke',
      testDir: './tests/live',
      ...restPart('live'),
      use: { ...devices['Desktop Chrome'], baseURL: LIVE },
    },
    // Save drill (4 Dec 2026): only with DRILL=1, against the throwaway TEST copy of the save script (tests/drill). Never in
    // npm test or CI's runs; it needs DRILL_URL and DRILL_CODE, which are never in the repo.
    ...(process.env.DRILL ? [{ name: 'drill', testDir: './tests/drill', grep: /@drill\b/, retries: 0, use: { ...devices['Desktop Chrome'], baseURL: LOCAL } }] : []),
    // Live feature check (live-after-deploy.yml): the @live tests from the main suite, run against the DEPLOYED pages.
    // Only the site's own files come from the live site; Google sign-in, Drive and the save script stay pretend (tests/support/test.js).
    // Only defined when LIVE_FEATURES=1, so `npm test` and CI's mocked/phone runs never open the live site.
    ...(process.env.LIVE_FEATURES
      ? [{
          name: 'live-features',
          testDir: './tests/mocked',
          grep: /@live\b/,
          use: { ...devices['Desktop Chrome'], baseURL: LIVE, serviceWorkers: 'block' },
        }]
      : []),
  ],
  webServer: {
    command: 'node tests/support/static-server.js',
    url: LOCAL,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT), SITE_BASE: BASE },
  },
});
