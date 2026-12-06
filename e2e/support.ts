import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import {
  test as base,
  expect,
  type BrowserContext,
  type BrowserContextOptions,
  type CDPSession,
  type ConsoleMessage,
  type Download,
  type FullProject,
  type Locator,
  type Page,
  type Request,
  type Response,
} from '@playwright/test';
import { unzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { e2eBaseUrl } from '../scripts/lib/e2e-port.mjs';
import { readSelection, SELECTION_ENV } from '../scripts/lib/e2e-selection.mjs';
import { abortedFetch, abortedPageError } from '../scripts/lib/webkit-aborted.mjs';
import { checkLoaded } from '../scripts/page-weight.mjs';
import { makeHeic as encodeHeic, type YCbCr } from '../src/lib/vendor/heif.test-helpers';

export type ToolEntry = { id: string; title: string; presetOf: string | null };

export const OUT = path.resolve(import.meta.dirname, '..', 'out');

/**
 * True when out/ was built with page-view counting compiled in. The counter
 * lives in the layout, so the home page loads the chunk that names its script.
 */
export const analyticsBuild: boolean = (() => {
  const html = readFileSync(path.join(OUT, 'index.html'), 'utf8');
  return [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].some((match) =>
    readFileSync(path.join(OUT, match[1]!), 'utf8').includes('/_vercel/insights/'),
  );
})();

/**
 * The IndexNow key files in the export, as site paths: a root .txt file whose
 * content is its own name. Search engines fetch one to confirm a submission.
 */
export function indexNowKeyFiles(): string[] {
  return readdirSync(OUT)
    .filter((name) => name.endsWith('.txt'))
    .filter((name) => readFileSync(path.join(OUT, name), 'utf8').trim() === name.slice(0, -4))
    .map((name) => `/${name}`);
}

/** Every registered tool, read from the build output the site itself serves. */
export function allTools(): ToolEntry[] {
  const index = JSON.parse(readFileSync(path.join(OUT, 'search-index.json'), 'utf8')) as {
    tools: [string, string, string, string, number[], number[], string, number][];
  };
  return index.tools.map(([id, title, , , , , presetOf]) => ({
    id,
    title,
    presetOf: presetOf || null,
  }));
}

/**
 * The tool routes the smoke and offline tests visit: every one, or in a run
 * narrowed by `pnpm e2e:affected` (E2E_SELECTION), the ones a change can affect.
 * A selection naming a route the build lacks stops the run: it was computed
 * for another tree, and testing the wrong routes is worse than failing.
 */
export function toolsUnderTest(): ToolEntry[] {
  const tools = allTools();
  const selection = readSelection();
  if (!selection) return tools;
  const byId = new Map(tools.map((tool) => [tool.id, tool]));
  const missing = selection.tools.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new Error(
      `${SELECTION_ENV} names ${missing.join(', ')}, which the build in out/ does not have. ` +
        'Rebuild, then run "pnpm e2e:affected" again.',
    );
  }
  return selection.tools.map((id) => byId.get(id)!);
}

export type PageWatch = {
  /** What has gone wrong so far, as readable lines. */
  problems: string[];
  /**
   * Accepts problems matching `pattern` in this test, for the reason given.
   * Only for a test that provokes an error on purpose; the reason is required
   * so that every exemption says why it is not a fault.
   */
  allow(pattern: RegExp, reason: string): void;
  /** Fails if anything not allowed has gone wrong so far. */
  assertClean(context?: string): void;
  /** Detaches all event listeners so a reused page starts clean on the next route. */
  dispose(): void;
};

const watches = new WeakMap<Page, PageWatch>();

export { abortedFetch, abortedPageError };

/**
 * How each engine words a request that was cancelled rather than failed: Chromium, Firefox,
 * WebKit on a Mac, WebKit on Linux. WebKit on Linux says "Load request cancelled" where it says
 * "cancelled" on a Mac: its media engine cancels a range read of a blob: video to read the file
 * from the start instead, and its loader drops a duplicate request for a script chunk.
 */
export const CANCELLED_LOAD = /ERR_ABORTED|NS_BINDING_ABORTED|^cancelled$|^Load request cancelled$/;

/**
 * Records everything that should never happen on a page: console errors,
 * uncaught exceptions, failed or erroring requests, and any request that
 * leaves the site's own origin. Under the production CSP a blocked request
 * fires no request event at all, only a console error, so the console is
 * what catches it.
 *
 * One watch per page: calling this again for the same page returns the
 * watch already attached (the `test` below attaches one to every page).
 * Call `dispose()` when reusing a page across tests so listeners never
 * accumulate and route N's errors never bleed into route N+1.
 */
export function watchPage(page: Page): PageWatch {
  const existing = watches.get(page);
  if (existing) return existing;
  const problems: string[] = [];
  const allowed: { pattern: RegExp; reason: string }[] = [];
  const origin = new URL(e2eBaseUrl()).origin;

  const onConsole = (message: ConsoleMessage) => {
    if (message.type() === 'error' && !abortedFetch(message.text(), origin)) {
      problems.push(`console error: ${message.text()}`);
    }
  };
  const onPageError = (error: Error) => {
    if (abortedPageError(error, origin)) return;
    problems.push(`uncaught: ${error.message}`);
  };
  const onRequestFailed = (request: Request) => {
    const reason = request.failure()?.errorText ?? '';
    // Navigating away aborts in-flight prefetches, and an engine lets go of a
    // blob it has finished reading; that is not a failure. Each browser has
    // its own word for it: Chromium, Firefox, WebKit on a Mac and WebKit on
    // Linux (the GTK/WPE network layer) in that order. A cancelled load is
    // the only failure accepted: one that could not complete still fails.
    if (!CANCELLED_LOAD.test(reason)) {
      problems.push(`request failed: ${request.url()} ${reason}`);
    }
  };
  const onResponse = (response: Response) => {
    if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
  };
  const onRequest = (request: Request) => {
    const url = request.url();
    if (/^(blob|data):/.test(url)) return;
    if (new URL(url).origin !== origin) problems.push(`off-site request: ${url}`);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('requestfailed', onRequestFailed);
  page.on('response', onResponse);
  page.on('request', onRequest);

  let disposed = false;
  const watch: PageWatch = {
    problems,
    allow(pattern, reason) {
      if (!reason.trim()) throw new Error('watch.allow needs a reason');
      allowed.push({ pattern, reason });
    },
    assertClean(context = '') {
      const unexpected = problems.filter(
        (problem) => !allowed.some(({ pattern }) => pattern.test(problem)),
      );
      expect(unexpected, `${context} should produce no errors or off-site requests`).toEqual([]);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('requestfailed', onRequestFailed);
      page.off('response', onResponse);
      page.off('request', onRequest);
      if (watches.get(page) === watch) watches.delete(page);
    },
  };
  watches.set(page, watch);
  return watch;
}

/**
 * Watches the requests the page itself makes, so a test can wait until they have stopped. Start
 * it before `page.goto`.
 *
 * This is `waitForLoadState('networkidle')` without the frames a page embeds. The one such frame
 * is css-playground's preview: a sandboxed `srcdoc` document whose policy refuses every request.
 * In WebKit on Linux, Playwright's network idle never came on that page: it timed out after 60 s
 * in CI on every push, with the page loaded, the tool ready and every request in the trace
 * finished; on a Mac it passes. Playwright counts a frame idle only when its child frames are,
 * and that frame is the only thing the page has that others lack. Its requests are none of the
 * page's: the policy that stops them is tested in the tool's unit tests. If one of the page's
 * own requests never finishes, `quiet` fails and names it.
 */
export function watchNetwork(page: Page) {
  const inflight = new Set<Request>();
  let changed = Date.now();
  const own = (request: Request) => {
    try {
      return request.frame() === page.mainFrame();
    } catch {
      // A service worker's own request has no frame; it is not the page's.
      return false;
    }
  };
  const settle = (request: Request) => {
    if (inflight.delete(request)) changed = Date.now();
  };
  const onRequest = (request: Request) => {
    if (!own(request)) return;
    inflight.add(request);
    changed = Date.now();
  };
  // WebKit on Linux sometimes never reports the page's own document as finished (a smoke test on
  // the iPhone profile waited 30 s on it, with the page loaded and the tool ready). Once the
  // document has been parsed, all of it has arrived, so it is no longer in flight.
  const onDomContentLoaded = () => {
    for (const request of inflight) {
      if (request.isNavigationRequest()) settle(request);
    }
  };
  page.on('request', onRequest);
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  page.on('domcontentloaded', onDomContentLoaded);
  let disposed = false;
  return {
    /** Resolves once none of the page's requests has been in flight for `quietMs`. */
    async quiet(quietMs = 150, timeoutMs = 30_000): Promise<void> {
      const deadline = Date.now() + timeoutMs;
      while (inflight.size > 0 || Date.now() - changed < quietMs) {
        if (Date.now() > deadline) {
          const urls = [...inflight].map((request) => request.url());
          throw new Error(`requests still in flight after ${timeoutMs} ms: ${urls.join(', ')}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    },
    /** Detaches all event listeners so a reused page never leaks listeners across routes. */
    dispose(): void {
      if (disposed) return;
      disposed = true;
      page.off('request', onRequest);
      page.off('requestfinished', settle);
      page.off('requestfailed', settle);
      page.off('domcontentloaded', onDomContentLoaded);
      inflight.clear();
    },
  };
}

/**
 * The `test` every tool interaction test uses (e2e/tools.spec.ts and each
 * tool's tool.e2e.ts). It watches the page for the whole test and, once the
 * test has passed, fails it on any console error, failed request or off-site
 * request, so processing someone's input is checked as closely as loading
 * the page. A test that provokes an error on purpose says so with
 * `watch.allow(pattern, reason)`.
 */
export const test = base.extend<{ watch: PageWatch }>({
  watch: [
    async ({ page }, provide, testInfo) => {
      const watch = watchPage(page);
      try {
        await provide(watch);
        // A test that already failed has said what went wrong.
        if (testInfo.status === 'passed') {
          watch.assertClean(`${testInfo.title}, from start to end,`);
        }
      } finally {
        watch.dispose();
      }
    },
    { auto: true },
  ],
});

export { expect };

export type ScriptWatch = {
  /** Same-origin script pathnames fetched while this watch was active. */
  urls: string[];
  /** Detaches the response listener so a reused page never bleeds scripts across routes. */
  dispose(): void;
};

/**
 * Records the addresses of the same-origin scripts a page fetches (its
 * chunks, and any worker or engine it starts), for `expectWithinWeight`.
 * The service worker's script and page-view counting are not the page's own.
 */
export function watchScripts(page: Page): ScriptWatch {
  const origin = new URL(e2eBaseUrl()).origin;
  const urls: string[] = [];
  const onResponse = (response: Response) => {
    const url = new URL(response.url());
    if (url.origin !== origin || !response.ok()) return;
    if (!/\.m?js$/.test(url.pathname)) return;
    if (url.pathname === '/sw.js' || url.pathname.startsWith('/_vercel/')) return;
    urls.push(decodeURIComponent(url.pathname));
  };
  page.on('response', onResponse);
  let disposed = false;
  return {
    urls,
    dispose() {
      if (disposed) return;
      disposed = true;
      page.off('response', onResponse);
    },
  };
}

/**
 * Holds what the page really loaded before any interaction to its budget in
 * page-weight.config.json. `pnpm weight` reads the same budgets from the
 * build alone and cannot see an import() that runs as soon as a page mounts.
 */
export function expectWithinWeight(route: string, scripts: readonly string[] | ScriptWatch): void {
  const urls = 'urls' in scripts ? scripts.urls : scripts;
  const result = checkLoaded(OUT, route, urls);
  expect(
    result.failures,
    `${route}: JavaScript loaded before interaction (${result.scripts.length} files)`,
  ).toEqual([]);
}

export type ReusablePageOptions = {
  /** Extra BrowserContext options layered on top of the Playwright project's `use` settings. */
  contextOptions?: BrowserContextOptions;
  /**
   * When true for this project and browser, disables Chromium's HTTP and memory cache via a
   * persistent CDP session on the worker page so `watchScripts` / `expectWithinWeight` measures
   * the exact same cold load as a fresh context.
   */
  disableCache?: (projectName: string, browserName: string) => boolean;
  /** Extra cleanup run after `about:blank` and storage clearing on a passing test. */
  reset?: (page: Page, context: BrowserContext) => Promise<void>;
};

const CONTEXT_OPTION_KEYS = [
  'acceptDownloads',
  'baseURL',
  'colorScheme',
  'deviceScaleFactor',
  'extraHTTPHeaders',
  'hasTouch',
  'httpCredentials',
  'ignoreHTTPSErrors',
  'isMobile',
  'javaScriptEnabled',
  'locale',
  'offline',
  'permissions',
  'reducedMotion',
  'serviceWorkers',
  'timezoneId',
  'userAgent',
  'viewport',
] as const;

function projectContextOptions(
  projectUse: FullProject['use'],
  overrides: BrowserContextOptions = {},
): BrowserContextOptions {
  const options: Record<string, unknown> = {};
  const source = projectUse as Record<string, unknown>;
  for (const key of CONTEXT_OPTION_KEYS) {
    if (source[key] !== undefined) options[key] = source[key];
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) options[key] = value;
  }
  return options as BrowserContextOptions;
}

type PagePool = {
  acquire(): Promise<{ context: BrowserContext; page: Page }>;
  discard(): Promise<void>;
};

/**
 * Builds a Playwright `test` instance that shares one worker-scoped `BrowserContext` and `Page`
 * across per-route tests (`reusedPage`). Between passing tests it clears `localStorage` and
 * `sessionStorage` and navigates to `about:blank` so route N's DOM, timers and workers are
 * torn down before route N+1 begins. If a test fails, times out, or closes the page, the context
 * is closed and recreated so a dirty or crashed page never poisons subsequent tests.
 */
export function createReusablePageTest(options: ReusablePageOptions = {}) {
  return base.extend<{ reusedPage: Page }, { _reusablePool: PagePool }>({
    _reusablePool: [
      async ({ browser, browserName }, provide, workerInfo) => {
        let context: BrowserContext | null = null;
        let page: Page | null = null;
        let cdp: CDPSession | null = null;

        const discard = async () => {
          const activeCdp = cdp;
          const activeContext = context;
          cdp = null;
          page = null;
          context = null;
          await activeCdp?.detach().catch(() => undefined);
          await activeContext?.close().catch(() => undefined);
        };

        const acquire = async () => {
          if (context && page && !page.isClosed()) return { context, page };
          await discard();
          const ctx = await browser.newContext(
            projectContextOptions(workerInfo.project.use, options.contextOptions),
          );
          const nextPage = await ctx.newPage();
          let nextCdp: CDPSession | null = null;
          if (options.disableCache?.(workerInfo.project.name, browserName)) {
            if (browserName !== 'chromium') {
              await ctx.close();
              throw new Error(`disableCache requires Chromium, not ${browserName}`);
            }
            nextCdp = await ctx.newCDPSession(nextPage);
            // Kept attached for the page's lifetime: detaching resets cache disabling in Chromium.
            await nextCdp.send('Network.enable');
            await nextCdp.send('Network.setCacheDisabled', { cacheDisabled: true });
          }
          context = ctx;
          page = nextPage;
          cdp = nextCdp;
          return { context, page };
        };

        try {
          await provide({ acquire, discard });
        } finally {
          await discard();
        }
      },
      { scope: 'worker' },
    ],

    reusedPage: async ({ _reusablePool }, provide, testInfo) => {
      // A retry starts from a fresh context. Playwright traces every context created or open
      // during a test (this one included) as the `trace` option says; starting a trace here too
      // fails with "Tracing has been already started".
      const retried = testInfo.retry > 0;
      if (retried) await _reusablePool.discard();

      const { context, page } = await _reusablePool.acquire();

      let passed = false;
      try {
        await provide(page);
        passed = testInfo.status === 'passed';
      } finally {
        if (!passed || retried || page.isClosed()) {
          await _reusablePool.discard();
        } else {
          try {
            await page.evaluate(() => {
              try {
                localStorage.clear();
                sessionStorage.clear();
              } catch {
                // Opaque origins such as about:blank have no web storage to clear.
              }
            });
            await page.goto('about:blank');
            await options.reset?.(page, context);
          } catch {
            await _reusablePool.discard();
          }
        }
      }
    },
  });
}

/**
 * Resolves once the app has hydrated: the root layout's effects — both
 * PaletteMount's shortcut hand-over and FileLayer's document listeners — have
 * run. A load event can come first, in WebKit and Firefox especially, and an
 * event sent before then meets no listener.
 */
export async function appReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      (window as unknown as Record<string, unknown>).__earlyPalette === undefined &&
      document.getElementById('file-drop')?.hasAttribute('data-ready') === true,
  );
}

/** Waits for a tool's code to load and mount. */
export async function toolReady(page: Page): Promise<void> {
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-tool-error]')).toHaveCount(0);
}

export async function openTool(page: Page, id: string): Promise<void> {
  await page.goto(`/${id}/`);
  await toolReady(page);
  await appReady(page);
  // Let passive effects from the tool's first commit (such as LazyResultBar's
  // first-interaction listeners) finish registering before the caller acts.
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))),
  );
}

/** What a capture tool can need from the browser, as the media-capture engine names it. */
export type CaptureNeed = 'userMedia' | 'screen' | 'recording';

/**
 * The words a capture tool shows in place of its control when the browser lacks a need, in the
 * order the engine checks them (`captureProblem`): the first missing one is the one shown.
 */
const CAPTURE_REFUSALS: [need: 'secure' | CaptureNeed, words: RegExp][] = [
  ['secure', /needs a secure \(https\) connection/],
  ['screen', /This browser cannot record the screen\./],
  ['userMedia', /This browser does not let web pages use a microphone or camera\./],
  ['recording', /This browser cannot record audio or video from a web page\./],
];

/**
 * Removes `MediaRecorder` before the page loads, as Playwright's WebKit on Linux lacks it, so the
 * path CI takes there is proven in every browser on any machine.
 */
export async function withoutMediaRecorder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
  });
}

/**
 * Whether a capture tool offers its control in this browser, proven either way.
 *
 * Which capture APIs a browser has does not follow from its name: Playwright's WebKit on Linux
 * has `getUserMedia` and `getDisplayMedia` but no `MediaRecorder`, Safari on a Mac has all three,
 * and no phone has `getDisplayMedia`. A tool shows its control where the browser has what it
 * needs and an alert in its place where it does not. So a test never assumes the control: it
 * reads what the page's own globals offer, the way the engine does (`detectCapture`), and holds
 * the page to it. Where everything is there, the control must be shown and no refusal; then this
 * returns true and the test goes on along the supported path. Where something is missing, the
 * alert must name the first missing thing and the control must be absent (never a dead button);
 * then this returns false, and the test has proven the unsupported path. Call it after
 * `openTool`, and after any init script that removes or replaces an API.
 */
export async function captureChoice(
  page: Page,
  control: Locator,
  needs: CaptureNeed[],
): Promise<boolean> {
  const has = await page.evaluate(() => {
    const devices = navigator.mediaDevices as Partial<MediaDevices> | undefined;
    return {
      secure: window.isSecureContext !== false,
      userMedia: typeof devices?.getUserMedia === 'function',
      screen: typeof devices?.getDisplayMedia === 'function',
      recording: typeof window.MediaRecorder === 'function',
    };
  });
  const missing = CAPTURE_REFUSALS.find(
    ([need]) => (need === 'secure' || needs.includes(need)) && !has[need],
  );
  const anyRefusal = page
    .getByRole('alert')
    .filter({ hasText: new RegExp(CAPTURE_REFUSALS.map(([, words]) => words.source).join('|')) });
  if (!missing) {
    await expect(control).toBeVisible();
    await expect(anyRefusal).toHaveCount(0);
    return true;
  }
  await expect(page.getByRole('alert').filter({ hasText: missing[1] })).toBeVisible();
  await expect(control).toHaveCount(0);
  return false;
}

/**
 * Makes every `AudioContext` the page creates behave as on a computer with no audio output: it
 * never reaches `running` and its clock stays at 0, as Firefox does on a CI runner with no sound
 * device. The real context is suspended as well, so, as there, nothing it was given plays or
 * ends (no `ended` event fires). Call before `page.goto`. Rendering to a file does not use a
 * live context, so it is untouched.
 */
export async function stallAudioClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const Context = scope.AudioContext ?? scope.webkitAudioContext;
    if (!Context) return;
    const suspend = Context.prototype.suspend;
    class Stalled extends Context {
      constructor(options?: AudioContextOptions) {
        super(options);
        void suspend.call(this).catch(() => undefined);
      }
    }
    if (scope.AudioContext) scope.AudioContext = Stalled;
    if (scope.webkitAudioContext) scope.webkitAudioContext = Stalled;
    Object.defineProperty(Context.prototype, 'currentTime', { configurable: true, get: () => 0 });
    Object.defineProperty(Context.prototype, 'state', {
      configurable: true,
      get: () => 'suspended',
    });
    Context.prototype.resume = () => Promise.resolve();
  });
}

/**
 * Waits until the service worker reports the open tool page as saved, and
 * returns what it says: "ready" (works offline now) or "engine" (works
 * offline once the tool's engine has been downloaded by a first run).
 */
export async function savedForOffline(page: Page): Promise<string> {
  const fact = page.locator('[data-offline-fact]');
  await expect(fact, 'the page is saved for offline use').toBeVisible({ timeout: 30_000 });
  return (await fact.getAttribute('data-offline-fact')) ?? '';
}

/** Waits until the service worker has saved the open page, whatever kind of page it is. */
export async function pageSavedForOffline(page: Page): Promise<void> {
  await expect(
    page.locator('[data-offline-strip][data-offline-saved]'),
    'the page is saved for offline use',
  ).toBeAttached({ timeout: 30_000 });
}

/**
 * The files of one engine (`/vendor/<engine>/…`) the service worker holds in
 * its caches, as sorted paths.
 *
 * For the offline test of an engine tool: after the tool's first run, every
 * file the engine needs is here. qpdf has no tool yet; its first tool's
 * offline test (open, run once, reload offline, run again, as the Tesseract
 * test does) should assert
 * `expect.poll(() => savedEngineFiles(page, 'qpdf')).toEqual(['/vendor/qpdf/qpdf.js', '/vendor/qpdf/qpdf.wasm'])`
 * between the two runs.
 */
export async function savedEngineFiles(page: Page, engine: string): Promise<string[]> {
  return page.evaluate(async (prefix) => {
    const found = new Set<string>();
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith(prefix)) found.add(pathname);
      }
    }
    return [...found].sort();
  }, `/vendor/${engine}/`);
}

/**
 * Cuts the network for the page and for its service worker, and empties the
 * browser's HTTP cache so that only the service worker's own caches can
 * answer. Without that, Chromium serves /_next/static and most /vendor files
 * from its disk cache while offline, and an offline test would pass even if
 * the worker had saved nothing. Browsers evict that cache whenever they like;
 * the worker's caches are the only thing the site can rely on.
 *
 * Chromium only: clearing the cache needs the DevTools protocol, and other
 * engines do not cut a service worker's own requests with `setOffline`.
 */
export async function goOffline(page: Page): Promise<void> {
  const browserName = page.context().browser()?.browserType().name();
  if (browserName !== 'chromium') {
    throw new Error(`offline tests need Chromium to emulate offline, not ${browserName}`);
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Network.clearBrowserCache');
  } finally {
    await cdp.detach();
  }
  await page.context().setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
}

/**
 * Waits for everything that is arriving to have arrived: every animation and
 * transition that has an end (a fade, a surface opening, a colour settling) is
 * let finish. Loops that show work in progress are left running, and the wait
 * is capped, so a page that keeps starting animations cannot hold a test. Use
 * it before judging what a page looks like or measuring something that is
 * still growing into place: mid-fade, text has less contrast than it will
 * have, and a surface that is opening is smaller than it will be. WebKit and
 * Firefox are often still running one when a scan starts.
 */
export async function atRest(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.race([
      Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => {
            const end = Number(animation.effect?.getComputedTiming().endTime);
            return animation.playState === 'running' && Number.isFinite(end);
          })
          .map((animation) => animation.finished),
      ),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]),
  );
}

/** Fails on serious or critical WCAG 2.2 A/AA violations. */
export async function expectAccessible(page: Page, context: string): Promise<void> {
  const scan = async () => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    return results.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => ({
        rule: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.slice(0, 3).map((node) => ({
          target: node.target.join(' '),
          summary: node.failureSummary?.split('\n').slice(0, 3).join(' | '),
        })),
      }));
  };
  // A page is judged at rest, not on a frame of something fading in. A scan
  // takes a second or so, and a tool that finishes work in that time shows its
  // result arriving: so a finding is only a finding if it is still there once
  // everything has arrived.
  await atRest(page);
  let blocking = await scan();
  if (blocking.length > 0) {
    await atRest(page);
    blocking = await scan();
  }
  expect(blocking, `${context}: accessibility violations`).toEqual([]);
}

/** The page must never scroll sideways, at any width. */
export async function expectNoSidewaysScroll(page: Page, context: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${context}: horizontal overflow in pixels`).toBeLessThanOrEqual(1);
}

/**
 * The entry with this name under the caret beside Save in the result bar:
 * another format, mostly. A key is pressed first, because a result that was
 * on the page on arrival only gets its bar at the first sign of a person.
 */
export async function otherWayToSave(page: Page, name: string | RegExp): Promise<Locator> {
  await page.keyboard.press('Shift');
  await page.getByRole('button', { name: 'More ways to save' }).click();
  return page.getByRole('menuitem', { name });
}

export async function readDownload(download: Download): Promise<Buffer> {
  const file = await download.path();
  return readFileSync(file);
}

const OFFERED_NAMES = '__e2eOfferedNames';

/**
 * Notes, in the page, the name each download link offers (its `download` attribute) as it is
 * clicked. Every download on the site goes through such a link (`downloadBlob`), clicked from
 * script, so a capturing listener on the window sees each one without changing the page.
 */
async function noteOfferedNames(page: Page): Promise<void> {
  await page.evaluate((key) => {
    const store = window as unknown as Record<string, string[] | undefined>;
    if (store[key]) return;
    const names: string[] = [];
    store[key] = names;
    window.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        if (target instanceof HTMLAnchorElement && target.hasAttribute('download')) {
          names.push(target.download);
        }
      },
      true,
    );
  }, OFFERED_NAMES);
}

async function takeOfferedNames(page: Page): Promise<string[]> {
  return page.evaluate(
    (key) => (window as unknown as Record<string, string[] | undefined>)[key]?.splice(0) ?? [],
    OFFERED_NAMES,
  );
}

/**
 * What a click saved, in any browser: the name the page offered and the bytes saved.
 *
 * The name is the one the tool asked for, not the one the file ended up with: what a platform
 * does with a name is its own business (WebKit on Linux replaces spaces with underscores; Safari
 * on a Mac keeps them), and a test of the tool must pass on all of them. `savedAs` is the
 * platform's name, for a test that has a reason to look.
 *
 * Chromium and WebKit report a download. Firefox, left to itself, saves a file it can display
 * (WebP, AVIF, SVG) and then opens it in a new tab, which Playwright reports as a page at a file:
 * address instead. The Firefox project switches that off, and this copes with either.
 */
export async function savedFile(
  page: Page,
  trigger: () => Promise<void>,
): Promise<{ name: string; savedAs: string; bytes: Buffer }> {
  await noteOfferedNames(page);
  await takeOfferedNames(page);
  // Whichever does not happen is left waiting until the page closes.
  const never = new Promise<never>(() => undefined);
  const downloaded = page.waitForEvent('download').then(
    async (download) => ({
      savedAs: download.suggestedFilename(),
      bytes: await readDownload(download),
    }),
    () => never,
  );
  const opened = page.waitForEvent('popup').then(
    async (popup) => {
      const url = popup.url();
      if (!url.startsWith('file:')) return never;
      const file = fileURLToPath(url);
      const bytes = readFileSync(file);
      await popup.close();
      return { savedAs: path.basename(file), bytes };
    },
    () => never,
  );
  await trigger();
  const saved = await Promise.race([downloaded, opened]);
  const offered = await takeOfferedNames(page);
  expect(offered, 'one download link clicked for one saved file').toHaveLength(1);
  return { name: offered[0] ?? '', ...saved };
}

/** Taps where the project has a touch screen (the phones), clicks elsewhere. */
export async function activate(target: Locator): Promise<void> {
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

/**
 * Makes `createImageBitmap` behave as Chrome on Android does with a very large photo: a picture
 * 1,000 pixels wide or more comes back at 5/8 of its size. Call before opening the page.
 */
export async function shrinkLargeDecodes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.createImageBitmap.bind(window) as (
      ...args: unknown[]
    ) => Promise<ImageBitmap>;
    const shrinking = async (...args: unknown[]) => {
      const bitmap = await original(...args);
      if (!(args[0] instanceof Blob) || bitmap.width < 1000) return bitmap;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((bitmap.width * 5) / 8);
      canvas.height = Math.round((bitmap.height * 5) / 8);
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return original(canvas);
    };
    window.createImageBitmap = shrinking as typeof window.createImageBitmap;
  });
}

/** Whether this browser can write the given image type from a canvas. Safari's engine cannot write WebP. */
export async function canEncode(page: Page, type: string): Promise<boolean> {
  return page.evaluate(
    (wanted) =>
      new Promise<boolean>((resolve) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 2;
        canvas.toBlob((blob) => resolve(blob?.type === wanted), wanted);
      }),
    type,
  );
}

/* ------------------------------------------------------------------------ */
/* Fixtures, generated in memory so no binary files live in the repository.  */
/* ------------------------------------------------------------------------ */

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A real PNG with a colour gradient. `alpha` makes the right half transparent. */
export function makePng(width: number, height: number, options: { alpha?: boolean } = {}): Buffer {
  const channels = options.alpha ? 4 : 3;
  const raw = Buffer.alloc((width * channels + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * channels + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const at = row + 1 + x * channels;
      raw[at] = Math.round((x / Math.max(1, width - 1)) * 255);
      raw[at + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      raw[at + 2] = 140;
      if (options.alpha) raw[at + 3] = x < width / 2 ? 255 : 0;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = options.alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * Grey noise, the same for the same seed: every pixel independent, so any resampling that skips
 * source pixels shows as error against the true average. Returns the file and its grey values.
 */
export function makeNoisePng(
  width: number,
  height: number,
  seed = 1,
): { png: Buffer; grey: Uint8Array } {
  const grey = new Uint8Array(width * height);
  let state = seed >>> 0 || 1;
  for (let index = 0; index < grey.length; index += 1) {
    // xorshift32
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    grey[index] = state & 255;
  }
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const value = grey[y * width + x] ?? 0;
      raw.fill(value, row + 1 + x * 3, row + 4 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
  return { png, grey };
}

/** The red channel of an image file, as the page's browser decodes it. */
export async function decodedRed(
  page: Page,
  file: Buffer,
): Promise<{ width: number; height: number; red: number[] }> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const red: number[] = [];
    for (let index = 0; index < data.length; index += 4) red.push(data[index] ?? 0);
    return { width: bitmap.width, height: bitmap.height, red };
  }, file.toString('base64'));
}

/**
 * How far a reduction strays from the true average of the pixels each output pixel covers (root
 * mean square, 0 to 255). Only for whole-number reductions.
 */
export function boxFilterError(
  source: Uint8Array,
  sourceWidth: number,
  out: { width: number; height: number; red: number[] },
): number {
  const factor = sourceWidth / out.width;
  let sum = 0;
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      let total = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          total += source[(y * factor + dy) * sourceWidth + x * factor + dx] ?? 0;
        }
      }
      const diff = (out.red[y * out.width + x] ?? 0) - total / (factor * factor);
      sum += diff * diff;
    }
  }
  return Math.sqrt(sum / (out.width * out.height));
}

/**
 * A lossless WebP of one solid colour, written bit by bit: every prefix code holds a single
 * symbol, which takes no bits per pixel, so the file is a few bytes at any size. Opaque unless
 * `alpha` (0 to 254) is given. Made here because the browser under test may not write WebP.
 */
export function makeWebp(
  width: number,
  height: number,
  options: { rgb?: [number, number, number]; alpha?: number } = {},
): Buffer {
  const [red, green, blue] = options.rgb ?? [48, 112, 192];
  const alpha = options.alpha ?? 255;
  const bits: number[] = [];
  const put = (value: number, count: number) => {
    for (let index = 0; index < count; index += 1) bits.push((value >> index) & 1);
  };
  put(width - 1, 14);
  put(height - 1, 14);
  put(alpha < 255 ? 1 : 0, 1);
  put(0, 3); // version
  put(0, 1); // no transforms
  put(0, 1); // no colour cache
  put(0, 1); // no meta prefix codes
  // Green (with lengths), red, blue, alpha and distance: each a simple code of one 8-bit symbol.
  for (const symbol of [green, red, blue, alpha, 0]) {
    put(1, 1);
    put(0, 1);
    put(1, 1);
    put(symbol, 8);
  }
  const data = Buffer.alloc(1 + Math.ceil(bits.length / 8));
  data[0] = 0x2f;
  bits.forEach((bit, index) => {
    data[1 + (index >> 3)] = (data[1 + (index >> 3)] ?? 0) | (bit << (index & 7));
  });
  const padded = data.length % 2 ? Buffer.concat([data, Buffer.alloc(1)]) : data;
  const chunk = Buffer.alloc(8);
  chunk.write('VP8L', 0, 'ascii');
  chunk.writeUInt32LE(data.length, 4);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(4 + chunk.length + padded.length, 4);
  riff.write('WEBP', 8, 'ascii');
  return Buffer.concat([riff, chunk, padded]);
}

/**
 * A valid HEVC-coded HEIC image of known dimensions (multiples of 16) and optional
 * `irot` anticlockwise rotation. Decodes cleanly in libheif and native HEIC decoders.
 */
export function makeHeic(
  width: number,
  height: number,
  options: { rotation?: 0 | 90 | 180 | 270; ycbcr?: YCbCr } = {},
): Buffer {
  const colour = options.ycbcr ?? [145, 54, 34];
  const bytes = encodeHeic([{ width, height, pixel: () => colour, rotation: options.rotation }]);
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Width and height from a PNG file's header. */
export function pngSize(png: Buffer): { width: number; height: number } {
  expect(png.subarray(1, 4).toString('ascii'), 'PNG signature').toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Width and height from a JPEG's start-of-frame segment (baseline or progressive). */
export function jpegSize(jpeg: Buffer): { width: number; height: number } {
  expect(jpeg.subarray(0, 2).toString('hex'), 'JPEG signature').toBe('ffd8');
  let at = 2;
  while (at + 9 < jpeg.length) {
    expect(jpeg[at], `JPEG marker at byte ${at}`).toBe(0xff);
    const marker = jpeg[at + 1]!;
    // SOF0 to SOF15, except DHT (c4), JPG (c8) and DAC (cc), which share the range.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: jpeg.readUInt16BE(at + 7), height: jpeg.readUInt16BE(at + 5) };
    }
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  throw new Error('no start-of-frame segment in this JPEG');
}

/** A PDF whose page n is n * 10 points wide, so page order can be verified. */
export async function makePdf(pageCount: number, firstWidth = 10): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pageCount; page += 1) pdf.addPage([firstWidth + page * 10, 200]);
  return Buffer.from(await pdf.save());
}

export async function pdfPageWidths(data: Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(data)).getPages().map((page) => page.getWidth());
}

/** A mono 16-bit PCM WAV containing a sine tone. */
export function makeWav(seconds: number, sampleRate = 8000): Buffer {
  const samples = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(samples * 2);
  for (let index = 0; index < samples; index += 1) {
    data.writeInt16LE(
      Math.round(Math.sin((index / sampleRate) * 2 * Math.PI * 440) * 12_000),
      index * 2,
    );
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Duration in seconds of a PCM WAV, from its header. */
export function wavSeconds(wav: Buffer): number {
  expect(wav.subarray(0, 4).toString('ascii'), 'WAV signature').toBe('RIFF');
  const byteRate = wav.readUInt32LE(28);
  const dataAt = wav.indexOf(Buffer.from('data', 'ascii'), 12);
  return wav.readUInt32LE(dataAt + 4) / byteRate;
}

export function makeZip(files: Record<string, string>): Buffer {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, text] of Object.entries(files)) entries[name] = new TextEncoder().encode(text);
  return Buffer.from(zipSync(entries));
}

export function unzip(data: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, bytes] of Object.entries(unzipSync(data)))
    out[name] = new TextDecoder().decode(bytes);
  return out;
}

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}
