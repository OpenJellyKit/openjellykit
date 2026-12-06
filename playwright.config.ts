import { defineConfig, devices } from '@playwright/test';
import { e2eBaseUrl, e2ePort } from './scripts/lib/e2e-port.mjs';
import { CROSS_ENGINE_SPECS, fileMatcher, readSelection } from './scripts/lib/e2e-selection.mjs';

/*
 * The port is this checkout's own (see scripts/lib/e2e-port.mjs) and a server
 * that is already listening on it is never reused: the suite starts its own
 * or fails. E2E_REUSE_SERVER=1 opts back in, for working against a `pnpm
 * serve` you started yourself; e2e/global-setup.ts then still refuses a
 * server that is serving some other build.
 */
const PORT = e2ePort();
const BASE_URL = e2eBaseUrl();

/**
 * The suite runs against the static export in out/, served as plain files with
 * the production headers from vercel.json (see scripts/serve.mjs). Build first:
 * `pnpm e2e` does both, `pnpm e2e:only` reuses an existing build.
 *
 * Chromium, the default suite (`pnpm e2e`, `pnpm e2e:only`):
 *
 *   desktop-light   everything but the offline specs, at desktop width, light theme
 *   phone-dark      the same at phone width in the dark theme
 *   offline         a sample of tools and the site around them, used for real
 *                   with the connection cut
 *
 * Every tool route with no connection (`pnpm e2e:offline`, sharded in CI):
 *
 *   offline-all     the reload-offline check for every tool route
 *
 * Other engines (`pnpm e2e:browsers`, sharded in CI): the smoke suite over
 * every route, the site chrome tests (e2e/chrome.spec.ts: search, header,
 * grids, focus), the tool interaction tests, the site-health checks (trust
 * pages, home overview, search snippets), each tool's own tool.e2e.ts, the
 * checks of the libraries no tool uses yet (e2e/dependencies.spec.ts), the
 * search tests, the result bar's tests, the file launcher
 * (e2e/file-launcher.spec.ts), the home page's hero (e2e/home-hero.spec.ts) and
 * the motion system (e2e/motion.spec.ts).
 *
 *   webkit-desktop  the engine of desktop Safari
 *   webkit-iphone   the same engine with an iPhone's screen, touch and user agent
 *   firefox-desktop Firefox
 *
 * Specs live in e2e/. A tool may keep a browser test of its own next to its
 * code, as src/tools/<category>/<slug>/tool.e2e.ts; it runs in every project
 * that runs the tool interaction tests.
 */

/*
 * `pnpm e2e:affected` narrows a run to what a change can affect by naming a
 * selection file in E2E_SELECTION (scripts/lib/e2e-selection.mjs): the smoke
 * and offline tests then visit only the routes it lists (and the site's own
 * pages), the tools' own tests are only theirs, and the other engines keep a
 * cross-engine spec only when it uses one of those tools. Without it, or with
 * a selection that says `full`, every suite runs as described above.
 */
const selection = readSelection();

const SPECS = [
  'e2e/**/*.spec.ts',
  ...(selection ? selection.toolSpecs.map(fileMatcher) : ['src/tools/**/tool.e2e.ts']),
];
const OFFLINE_SPECS = /offline(-all)?\.spec\.ts$/;
const SMOKE_AND_TOOLS = [
  /e2e\/smoke\.spec\.ts$/,
  // The site chrome, the tool interaction tests, site-health, search, result-bar,
  // error-reports (stacks and listeners differ between engines), file-launcher,
  // home-hero, motion (each engine has its own animations, dialogs and view
  // transitions), and the libraries no tool uses yet, each called in every engine.
  ...(selection ? selection.crossEngineSpecs : CROSS_ENGINE_SPECS).map(fileMatcher),
  ...(selection ? selection.toolSpecs.map(fileMatcher) : [/tool\.e2e\.ts$/]),
];
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };

const desktop = {
  ...devices['Desktop Chrome'],
  viewport: DESKTOP_VIEWPORT,
  colorScheme: 'light' as const,
};

export default defineConfig({
  testDir: '.',
  testMatch: SPECS,
  outputDir: './test-results',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Standard CI runners have two cores; Playwright would otherwise use one.
  workers: process.env.CI ? '100%' : undefined,
  // A broken build fails everything: stop early rather than burn the whole run.
  maxFailures: process.env.CI ? 25 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    // Passing runs never pay to trace to disk; CI retries still capture full traces on failure.
    trace: process.env.CI ? 'on-first-retry' : 'off',
    acceptDownloads: true,
  },
  projects: [
    { name: 'desktop-light', testIgnore: OFFLINE_SPECS, use: desktop },
    {
      name: 'phone-dark',
      testIgnore: OFFLINE_SPECS,
      use: { ...devices['Pixel 7'], colorScheme: 'dark' },
    },
    { name: 'offline', testMatch: /e2e\/offline\.spec\.ts$/, use: desktop },
    { name: 'offline-all', testMatch: /e2e\/offline-all\.spec\.ts$/, use: desktop },
    {
      name: 'webkit-desktop',
      testMatch: SMOKE_AND_TOOLS,
      use: { ...devices['Desktop Safari'], viewport: DESKTOP_VIEWPORT, colorScheme: 'light' },
    },
    {
      name: 'webkit-iphone',
      testMatch: SMOKE_AND_TOOLS,
      use: { ...devices['iPhone 15'], colorScheme: 'dark' },
    },
    {
      name: 'firefox-desktop',
      testMatch: SMOKE_AND_TOOLS,
      use: {
        ...devices['Desktop Firefox'],
        viewport: DESKTOP_VIEWPORT,
        colorScheme: 'light',
        launchOptions: {
          firefoxUserPrefs: {
            // Firefox opens a saved WebP, AVIF or SVG in a new tab. The tests
            // read what was saved; a tab stealing the page gets in the way.
            'browser.download.viewableInternally.enabledTypes': '',
          },
        },
      },
    },
  ],
  webServer: {
    command: `node scripts/serve.mjs --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: process.env.E2E_REUSE_SERVER === '1',
    timeout: 30_000,
  },
});
