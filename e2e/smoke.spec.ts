import { execFile } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { CROSS_ENGINE_SCANS, shouldScanAccessibility } from '../scripts/lib/e2e-selection.mjs';
import { checkLoaded, loadBudgets } from '../scripts/page-weight.mjs';
import {
  allTools,
  createReusablePageTest,
  expectAccessible,
  expectNoSidewaysScroll,
  expectWithinWeight,
  OUT,
  toolReady,
  toolsUnderTest,
  watchNetwork,
  watchPage,
  watchScripts,
} from './support';

/*
 * Visits every route the site has. This is the safety net for the whole
 * catalogue: a tool that fails to load, logs an error, makes an off-site
 * request, breaks the layout on a phone, or has a serious accessibility
 * problem fails here, with no test written specifically for it.
 *
 * Tool routes come from the built search index, so new tools are covered
 * automatically. `pnpm e2e:affected` narrows them to the routes a change can
 * affect (see toolsUnderTest in support.ts); the site's own pages always run.
 *
 * At desktop width it also holds each page to its JavaScript budget, counting
 * every script the browser fetched before anyone touched the page.
 */

// Offline SW registration and caching are proven in offline.spec.ts and offline-all.spec.ts;
// blocking the worker here avoids redundant SW installs and cache writes on every smoke route
// and lets page.route intercept requests directly (as in "the network wait").
test.use({ serviceWorkers: 'block' });

const measuresWeight = () => test.info().project.name === 'desktop-light';

// One worker-scoped BrowserContext + Page is reused across routes in this file, while keeping
// per-route tests for sharding, retries and per-route failure reporting. On desktop-light, CDP
// cache disabling stays attached so expectWithinWeight measures an exact cold load on every route.
const smokeTest = createReusablePageTest({
  contextOptions: { serviceWorkers: 'block' },
  disableCache: (projectName, browserName) =>
    projectName === 'desktop-light' && browserName === 'chromium',
});

const selectedTools = toolsUnderTest();
const selectedToolIds = new Set(selectedTools.map((tool) => tool.id));

/*
 * The accessibility scan reads the DOM, which is the same in every engine, so
 * it runs where layout differs: Chromium at desktop width and on a phone. The
 * other engines (WebKit desktop and iPhone, Firefox) load and check every page
 * just the same, but scan only CROSS_ENGINE_SCANS, one of each kind, so that a
 * problem only one engine's accessibility tree has can still surface.
 *
 * Presets render their host tool's exact UI/DOM layout with different starting
 * values, so when a preset's host is already in `selectedToolIds`, we skip the
 * redundant axe scan on the preset (while keeping every non-axe smoke assertion).
 * Set E2E_AXE_EVERY_ENGINE=1 to scan every page and preset in every project.
 */
const scansAccessibility = (route: string, presetOf: string | null = null) =>
  shouldScanAccessibility({
    route,
    projectName: test.info().project.name,
    presetOf,
    testedToolIds: selectedToolIds,
    everyEngine: process.env.E2E_AXE_EVERY_ENGINE === '1',
  });

const CATEGORIES = [
  'pdf',
  'image',
  'media',
  'code',
  'data',
  'text',
  'design',
  'calc',
  'security',
  'business',
  'social',
  'files',
];
const STATIC_PAGES = [
  '/',
  '/tools/',
  '/favorites/',
  '/recent/',
  '/settings/',
  '/privacy/',
  '/about/',
  '/terms/',
  '/contact/',
  '/methodology/',
  '/verify/',
  '/offline/',
  '/licenses/',
  ...CATEGORIES.map((id) => `/${id}/`),
];

for (const path of STATIC_PAGES) {
  smokeTest(`page ${path} loads cleanly`, async ({ reusedPage: page }) => {
    const watch = watchPage(page);
    const scripts = watchScripts(page);
    const network = watchNetwork(page);
    try {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('main')).toBeVisible();
      await network.quiet();
      await expectNoSidewaysScroll(page, path);
      if (scansAccessibility(path)) await expectAccessible(page, path);
      watch.assertClean(path);
      if (measuresWeight()) expectWithinWeight(path, scripts);
    } finally {
      watch.dispose();
      scripts.dispose();
      network.dispose();
    }
  });
}

test.describe('the network wait', () => {
  test('ignores an embedded frame and names a request that never ends', async ({ page }) => {
    const network = watchNetwork(page);
    try {
      await page.goto('/about/');
      await network.quiet();
      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.sandbox.add('allow-scripts');
        frame.srcdoc = '<p>preview</p>';
        document.body.append(frame);
      });
      await network.quiet();
      // A request the server is never allowed to answer stays in flight.
      await page.route('**/never-answered.txt', () => undefined);
      // The page can return from evaluate before the browser reports the request it started; wait
      // for the report, or the wait below could find nothing in flight yet.
      const asked = page.waitForRequest('**/never-answered.txt');
      await page.evaluate(() => {
        void fetch('/never-answered.txt').catch(() => undefined);
      });
      await asked;
      await expect(network.quiet(200, 2_000)).rejects.toThrow(/never-answered\.txt/);
    } finally {
      network.dispose();
    }
  });
});

test.describe.serial('reused page invariants', () => {
  smokeTest(
    'detaches watchers without leaking listeners or bleeding errors across routes',
    async ({ reusedPage: page }) => {
      const events = [
        'console',
        'pageerror',
        'request',
        'response',
        'requestfailed',
        'requestfinished',
        'domcontentloaded',
      ] as const;
      const emitter = page as unknown as EventEmitter;
      const snapshot = () =>
        Object.fromEntries(events.map((name) => [name, emitter.listenerCount(name)]));
      const before = snapshot();

      const firstWatch = watchPage(page);
      const firstScripts = watchScripts(page);
      const firstNetwork = watchNetwork(page);
      try {
        await page.goto('/about/');
        await firstNetwork.quiet();
        await page.evaluate(() => console.error('synthetic route 1 error'));
        expect(firstWatch.problems).toContain('console error: synthetic route 1 error');
      } finally {
        firstWatch.dispose();
        firstScripts.dispose();
        firstNetwork.dispose();
      }

      expect(snapshot()).toEqual(before);

      const secondWatch = watchPage(page);
      const secondScripts = watchScripts(page);
      const secondNetwork = watchNetwork(page);
      try {
        await page.goto('/privacy/');
        await secondNetwork.quiet();
        secondWatch.assertClean('/privacy/ after route 1 error');
        // Seed web storage so the next test proves teardown clears it between routes.
        await page.evaluate(() => {
          localStorage.setItem('__e2e_leak_probe', 'stale');
          sessionStorage.setItem('__e2e_leak_probe', 'stale');
        });
      } finally {
        secondWatch.dispose();
        secondScripts.dispose();
        secondNetwork.dispose();
      }

      expect(snapshot()).toEqual(before);
    },
  );

  smokeTest(
    'clears web storage between routes and discards a closed page',
    async ({ reusedPage: page }) => {
      await page.goto('/about/');
      const leaked = await page.evaluate(() => ({
        local: localStorage.getItem('__e2e_leak_probe'),
        session: sessionStorage.getItem('__e2e_leak_probe'),
      }));
      expect(leaked).toEqual({ local: null, session: null });
      // Closing the page exercises the pool's discard-and-recreate recovery path for the next test.
      await page.close();
    },
  );

  smokeTest(
    'recreates a healthy page after close and matches fresh-context cold-load page weight',
    async ({ reusedPage: page, browser }, testInfo) => {
      expect(page.isClosed()).toBe(false);
      await page.goto('/about/');
      await expect(page.locator('h1')).toBeVisible();

      if (testInfo.project.name !== 'desktop-light') return;
      const route = '/code/json-formatter/';

      // Warm the reused context with earlier routes so HTTP/memory cache would hide shared chunks
      // if cache disabling were not active.
      await page.goto('/code/base64/');
      await toolReady(page);
      await page.goto('about:blank');

      const reusedScripts = watchScripts(page);
      const reusedNetwork = watchNetwork(page);
      try {
        await page.goto(route);
        await toolReady(page);
        await reusedNetwork.quiet();
      } finally {
        reusedScripts.dispose();
        reusedNetwork.dispose();
      }

      const freshContext = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        viewport: testInfo.project.use.viewport,
        colorScheme: testInfo.project.use.colorScheme,
        serviceWorkers: 'block',
      });
      let freshUrls: string[] = [];
      try {
        const freshPage = await freshContext.newPage();
        const freshScripts = watchScripts(freshPage);
        const freshNetwork = watchNetwork(freshPage);
        try {
          await freshPage.goto(route);
          await toolReady(freshPage);
          await freshNetwork.quiet();
          freshUrls = [...freshScripts.urls];
        } finally {
          freshScripts.dispose();
          freshNetwork.dispose();
        }
      } finally {
        await freshContext.close();
      }

      const reusedWeight = checkLoaded(OUT, route, reusedScripts.urls);
      const freshWeight = checkLoaded(OUT, route, freshUrls);
      expect(reusedWeight.scripts).toEqual(freshWeight.scripts);
      expect(reusedWeight.total).toBe(freshWeight.total);
      expect(reusedWeight.own).toBe(freshWeight.own);
      expect(reusedWeight.failures).toEqual([]);

      // Prove budget violations are still caught on the reused context's script list.
      const budgets = loadBudgets();
      const tight = checkLoaded(OUT, route, reusedScripts.urls, {
        budgets: { ...budgets, tool: { total: 1, own: 1, perToolInCategory: 0 } },
      });
      expect(tight.failures.length).toBeGreaterThan(0);
    },
  );
});

// CI retries a failed route once and traces the retry. Playwright traces every context a test
// creates, the reused one included, so the fixture must not start a trace of its own.
test('a retried route still gets a reused page', async ({ baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'one nested run covers the fixture');
  const probe = path.join(import.meta.dirname, 'retry-probe');
  const cli = path.join(import.meta.dirname, '..', 'node_modules', '@playwright', 'test', 'cli.js');
  const run = await new Promise<{ code: number | null; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [
        cli,
        'test',
        '--config',
        path.join(probe, 'retry-probe.config.ts'),
        '--output',
        testInfo.outputPath('probe'),
      ],
      { env: { ...process.env, E2E_PROBE_BASE_URL: baseURL } },
      (error, stdout, stderr) =>
        resolve({ code: error ? (error.code as number | null) : 0, output: stdout + stderr }),
    );
  });
  expect(run.code, run.output).toBe(0);
  expect(run.output).toMatch(/1 flaky/);
});

const tools = allTools();

test('the registry has tools in every category', () => {
  expect(tools.length).toBeGreaterThan(0);
  for (const category of CATEGORIES) {
    expect(
      tools.some((tool) => tool.id.startsWith(`${category}/`)),
      `category ${category}`,
    ).toBe(true);
  }
});

test('every page scanned in every engine exists', () => {
  const ids = new Set(tools.map((tool) => tool.id));
  for (const route of CROSS_ENGINE_SCANS) {
    expect(route.startsWith('/') ? STATIC_PAGES.includes(route) : ids.has(route), route).toBe(true);
  }
});

for (const tool of selectedTools) {
  smokeTest(`tool ${tool.id} loads cleanly`, async ({ reusedPage: page }) => {
    const watch = watchPage(page);
    const scripts = watchScripts(page);
    const network = watchNetwork(page);
    try {
      await page.goto(`/${tool.id}/`);
      await expect(page.locator('h1')).toHaveText(tool.title);
      await toolReady(page);
      // The tool has rendered something real inside its section.
      await expect(page.locator(`[data-tool="${tool.id}"]`)).not.toBeEmpty();
      // Every route says whose code it runs: its own, or its host's for a preset.
      await expect(page.locator(`[data-tool="${tool.id}"]`)).toHaveAttribute(
        'data-tool-host',
        tool.presetOf ?? tool.id,
      );
      await network.quiet();
      await expectNoSidewaysScroll(page, tool.id);
      if (scansAccessibility(tool.id, tool.presetOf)) await expectAccessible(page, tool.id);
      watch.assertClean(tool.id);
      if (measuresWeight()) expectWithinWeight(`/${tool.id}/`, scripts);
    } finally {
      watch.dispose();
      scripts.dispose();
      network.dispose();
    }
  });
}
