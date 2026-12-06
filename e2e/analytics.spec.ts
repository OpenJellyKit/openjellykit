import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { analyticsBuild, OUT, openTool, watchPage } from './support';

/*
 * Page-view counting is a build-time switch (see `analyticsFlag` in
 * next.config.ts). This file checks both sides of it, against whichever build
 * is in out/:
 *
 *   pnpm e2e             the default build: counting is not compiled in at all
 *   pnpm e2e:analytics   a build with the switch forced on
 *
 * The counting script itself only exists on Vercel, so the switched-on tests
 * serve a stand-in that follows the same protocol as the real one: it drains
 * the `window.vaq` queue, applies the `beforeSend` hook to the page address,
 * and posts the result to /_vercel/insights/view. Like the real one, it takes
 * the referrer from the document, without showing it to the hook, and sends
 * it with the first page view of a page load unless it names this site. (The
 * real script sends an empty referrer as an empty string; the stand-in leaves
 * it out.)
 */

const SCRIPT_PATH = '/_vercel/insights/script.js';

const STAND_IN = `(function () {
  var hook = function (event) { return event; };
  var settings = document.currentScript.dataset;
  var firstView = true;
  window.__insights = { loaded: true, disableAutoTrack: settings.disableAutoTrack, sdk: settings.sdkn };
  function handle(kind, value) {
    if (kind === 'beforeSend') { hook = value; return; }
    var referrer = document.referrer;
    var withReferrer = kind === 'pageview' && firstView;
    if (kind === 'pageview') firstView = false;
    var result = hook({ type: kind, url: location.href });
    if (result === null || result === false) return;
    var body = { kind: kind, o: result.url, dp: value && value.route, path: value && value.path };
    if (withReferrer && referrer && referrer.indexOf(location.host) === -1) body.r = referrer;
    fetch('/_vercel/insights/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  var queued = window.vaq || [];
  window.va = handle;
  for (var i = 0; i < queued.length; i++) handle(queued[i][0], queued[i][1]);
})();`;

type Sent = { kind: string; o: string; dp?: string; path?: string; r?: string };

/** Serves the stand-in script and records everything posted to the counter. */
async function standIn(page: Page) {
  const scriptRequests: string[] = [];
  const sent: Sent[] = [];
  await page.route(`**${SCRIPT_PATH}`, async (route) => {
    scriptRequests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/javascript', body: STAND_IN });
  });
  await page.route('**/_vercel/insights/view', async (route) => {
    sent.push(route.request().postDataJSON() as Sent);
    await route.fulfill({ status: 200, contentType: 'text/plain', body: 'ok' });
  });
  return { scriptRequests, sent };
}

function builtFiles(dir: string, pattern: RegExp, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'vendor') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) builtFiles(full, pattern, out);
    else if (pattern.test(entry.name)) out.push(full);
  }
  return out;
}

test.describe('page-view counting is off in this build', () => {
  test.skip(analyticsBuild, 'this build has counting switched on');

  test('no analytics code is in the build output', () => {
    // The licences page and its notice files credit the package by name; that
    // is text about it, not its code.
    const credits = /^(licenses|notices)\//;
    const offenders = builtFiles(OUT, /\.(html|js|txt)$/)
      .filter((file) => !credits.test(path.relative(OUT, file)))
      .filter((file) => /_vercel\/insights|vercel\/analytics/.test(readFileSync(file, 'utf8')));
    expect(offenders.map((file) => path.relative(OUT, file))).toEqual([]);
  });

  test('pages inject no script and send nothing to the counter', async ({ page }) => {
    const watch = watchPage(page);
    const counted: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/_vercel/')) counted.push(request.url());
    });

    await openTool(page, 'calc/unit-converter');
    await page.getByRole('link', { name: 'Home' }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForLoadState('networkidle');

    expect(counted).toEqual([]);
    await expect(page.locator('script[src*="_vercel"]')).toHaveCount(0);
    expect(await page.evaluate(() => typeof window.va)).toBe('undefined');
    watch.assertClean('counting off');
  });

  test('the privacy page and settings say so', async ({ page }) => {
    await page.goto('/privacy/');
    await expect(page.locator('[data-analytics="off"]')).toContainText('does not count page views');
    await page.goto('/settings/');
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Page-view counting' })).toHaveCount(0);
  });
});

test.describe('page-view counting is on in this build', () => {
  test.skip(!analyticsBuild, 'this build has counting switched off (run pnpm e2e:analytics)');

  test('every page carries the counter code', () => {
    const html = readFileSync(path.join(OUT, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1]!);
    const carriers = scripts.filter((src) =>
      readFileSync(path.join(OUT, src), 'utf8').includes(SCRIPT_PATH),
    );
    expect(carriers).toHaveLength(1);
    // The same chunk is in the layout, so it is on tool pages too.
    const toolHtml = readFileSync(path.join(OUT, 'calc/unit-converter/index.html'), 'utf8');
    expect(toolHtml).toContain(carriers[0]);
  });

  test('injects the first-party script once, with the hook queued before any page view', async ({
    page,
  }) => {
    // Hold the script back so the queue can be inspected exactly as the real script would find it.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${SCRIPT_PATH}`, async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    });

    // Not waiting for `load`: a script injected before that event holds it
    // back for as long as the script is held here, and the test would deadlock.
    await page.goto('/calc/unit-converter/?utm_source=newsletter#from=km&value=42', {
      waitUntil: 'domcontentloaded',
    });
    const tag = page.locator(`script[src="${SCRIPT_PATH}"]`);
    await expect(tag).toHaveCount(1);
    await expect(tag).toHaveAttribute('data-disable-auto-track', '1');
    await expect(tag).toHaveAttribute('data-sdkn', '@vercel/analytics/next');
    expect(await tag.evaluate((node) => (node as HTMLScriptElement).defer)).toBe(true);

    await expect.poll(() => page.evaluate(() => window.vaq?.length ?? 0)).toBeGreaterThan(1);
    const queue = await page.evaluate(() =>
      (window.vaq ?? []).map(([kind, value]) => [kind, typeof value === 'function' ? 'fn' : value]),
    );
    expect(queue[0]).toEqual(['beforeSend', 'fn']);
    const views = queue.filter(([kind]) => kind === 'pageview');
    expect(views).toEqual([
      ['pageview', { route: '/calc/[slug]/', path: '/calc/unit-converter/' }],
    ]);
    expect(queue.some(([kind]) => kind === 'event')).toBe(false);

    // The queued hook strips the address and refuses anything but a page view.
    // It is given a fixed address rather than the live one: the calculator
    // rewrites its fragment 200 ms after it mounts (dropping `from=km`, a
    // starting value), so on a slow machine location.href may already differ.
    const hooked = await page.evaluate(() => {
      const hook = (window.vaq ?? []).find(([kind]) => kind === 'beforeSend')?.[1] as (
        event: unknown,
      ) => { url: string } | null;
      const address = `${location.origin}/calc/unit-converter/?utm_source=newsletter#from=km&value=42`;
      return {
        origin: location.origin,
        view: hook({ type: 'pageview', url: address }),
        custom: hook({ type: 'event', url: address }),
      };
    });
    expect(hooked.view).toEqual({
      type: 'pageview',
      url: `${hooked.origin}/calc/unit-converter/`,
    });
    expect(hooked.custom).toBeNull();
    release();
  });

  test('reports the bare path of each page, across client-side navigation', async ({ page }) => {
    const watch = watchPage(page);
    const { scriptRequests, sent } = await standIn(page);

    await page.goto('/calc/unit-converter/?secret=1#from=km&to=mi&value=42');
    await expect.poll(() => sent.length).toBe(1);
    const origin = new URL(page.url()).origin;
    expect(sent[0]).toEqual({
      kind: 'pageview',
      o: `${origin}/calc/unit-converter/`,
      dp: '/calc/[slug]/',
      path: '/calc/unit-converter/',
    });

    // Changing a calculator's inputs rewrites the fragment. That is not a page view.
    await page.evaluate(() => history.replaceState(null, '', '#from=km&to=mi&value=4242'));
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Home' })
      .click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toEqual({ kind: 'pageview', o: `${origin}/`, dp: '/', path: '/' });

    await page.waitForLoadState('networkidle');
    expect(scriptRequests).toHaveLength(1);
    for (const event of sent) expect(event.o).not.toMatch(/[?#]/);
    expect(await page.evaluate(() => document.cookie)).toBe('');
    expect(await page.evaluate(() => window.__insights)).toEqual({
      loaded: true,
      disableAutoTrack: '1',
      sdk: '@vercel/analytics/next',
    });
    watch.assertClean('counting on');
  });

  test('a file handed to a tool is counted as a visit to the tool and nothing more', async ({
    page,
  }) => {
    const { sent } = await standIn(page);
    const NAME = 'payslip-march-private';
    await page.goto('/');
    await expect.poll(() => sent.length).toBe(1);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('main').getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await chooser.setFiles([
      { name: `${NAME}.txt`, mimeType: 'text/plain', buffer: Buffer.from('march 4200 net\n') },
    ]);
    // Answered in the home page, under the hero.
    const first = page.locator('section[data-launcher] [data-suggestion="1"]');
    // The link carries a hand-off token in its fragment.
    await expect(first).toHaveAttribute('href', /#h=[0-9a-f]{32}$/);
    await first.click();
    await expect(page.locator('section[data-tool][data-handoff-received="1"]')).toBeVisible();
    await expect.poll(() => sent.length).toBe(2);

    const origin = new URL(page.url()).origin;
    const tool = new URL(page.url()).pathname;
    expect(sent[1]).toEqual({
      kind: 'pageview',
      o: `${origin}${tool}`,
      dp: `/${tool.split('/')[1]}/[slug]/`,
      path: tool,
    });
    // Neither the token, nor the file's name, kind or size, in anything sent.
    const everything = JSON.stringify(sent);
    expect(everything).not.toMatch(/[?#]/);
    expect(everything).not.toContain(NAME);
    expect(everything).not.toMatch(/\.txt|text\/plain|4200|\bh=/i);
    expect(Object.keys(sent[1] ?? {}).sort()).toEqual(['dp', 'kind', 'o', 'path']);
  });

  test('names only the site a visitor came from, and has done so before the script runs', async ({
    page,
  }) => {
    const cameFrom = 'https://mail.example.org/inbox/msg-123?token=abc';
    // Hold the script back: the document must already answer with the bare site
    // at a moment when the script cannot have read anything yet.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const sent: Sent[] = [];
    await page.route(`**${SCRIPT_PATH}`, async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: STAND_IN });
    });
    await page.route('**/_vercel/insights/view', async (route) => {
      sent.push(route.request().postDataJSON() as Sent);
      await route.fulfill({ status: 200, contentType: 'text/plain', body: 'ok' });
    });

    // As above: a held script would hold back `load`, so do not wait for it.
    await page.goto('/calc/unit-converter/#from=km&value=42', {
      referer: cameFrom,
      waitUntil: 'domcontentloaded',
    });
    await expect(page.locator(`script[src="${SCRIPT_PATH}"]`)).toHaveCount(1);
    expect(await page.evaluate(() => window.__insights)).toBeUndefined();
    expect(await page.evaluate(() => document.referrer)).toBe('https://mail.example.org/');

    release();
    await expect.poll(() => sent.length).toBe(1);
    const origin = new URL(page.url()).origin;
    expect(sent[0]).toEqual({
      kind: 'pageview',
      o: `${origin}/calc/unit-converter/`,
      dp: '/calc/[slug]/',
      path: '/calc/unit-converter/',
      r: 'https://mail.example.org/',
    });

    // Moving on inside the site is a page view with no referrer at all.
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Home' })
      .click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toEqual({ kind: 'pageview', o: `${origin}/`, dp: '/', path: '/' });
    expect(JSON.stringify(sent)).not.toMatch(/inbox|msg-123|token/);
  });

  test('loads nothing and counts nothing when the referrer cannot be narrowed', async ({
    page,
  }) => {
    const { scriptRequests, sent } = await standIn(page);
    // A document that refuses the replacement and keeps answering in full.
    await page.addInitScript(() => {
      Object.defineProperty(document, 'referrer', {
        configurable: false,
        get: () => 'https://mail.example.org/inbox/msg-123?token=abc',
      });
    });

    await page.goto('/calc/unit-converter/');
    await expect(page.locator('[data-tool-ready]')).toBeAttached();
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Home' })
      .click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForLoadState('networkidle');

    expect(await page.evaluate(() => document.referrer)).toContain('msg-123');
    await expect(page.locator(`script[src="${SCRIPT_PATH}"]`)).toHaveCount(0);
    expect(scriptRequests).toEqual([]);
    expect(sent).toEqual([]);
  });

  test('the hook sends nothing while the document would give away more than a site', async ({
    page,
  }) => {
    await page.route(`**${SCRIPT_PATH}`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
    );
    await page.goto('/about/');
    await expect.poll(() => page.evaluate(() => window.vaq?.length ?? 0)).toBeGreaterThan(1);

    // The real script reads the referrer and calls the hook in one step, so
    // what the document answers during the call is what would be sent.
    const answers = await page.evaluate(() => {
      const hook = (window.vaq ?? []).find(([kind]) => kind === 'beforeSend')?.[1] as (
        event: unknown,
      ) => { url: string } | null;
      const view = { type: 'pageview', url: location.href };
      const answer = (referrer: string) => {
        Object.defineProperty(document, 'referrer', { configurable: true, get: () => referrer });
        return hook(view);
      };
      return {
        none: answer(''),
        site: answer('https://mail.example.org/'),
        page: answer('https://mail.example.org/inbox/msg-123'),
        query: answer('https://mail.example.org/?token=abc'),
      };
    });
    expect(answers.none).not.toBeNull();
    expect(answers.site).not.toBeNull();
    expect(answers.page).toBeNull();
    expect(answers.query).toBeNull();
  });

  test('can be switched off in settings, and then loads nothing', async ({ page }) => {
    const { scriptRequests, sent } = await standIn(page);
    await page.goto('/settings/');
    await expect.poll(() => sent.length).toBe(1);

    const toggle = page.getByRole('switch', { name: 'Count my page views' });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();

    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true }).click();
    await expect(page.locator('[data-analytics="on"]')).toContainText(
      'web analytics service of the company that hosts the site',
    );
    await page.waitForLoadState('networkidle');
    expect(sent).toHaveLength(1);

    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(scriptRequests).toHaveLength(1);
    await expect(page.locator(`script[src="${SCRIPT_PATH}"]`)).toHaveCount(0);
    expect(sent).toHaveLength(1);
  });

  test('without the stand-in the script is simply missing, as it is off Vercel', async ({
    page,
  }) => {
    // Documents what a locally built flag-on site does: one 404, nothing else breaks.
    const statuses: number[] = [];
    page.on('response', (response) => {
      if (response.url().endsWith(SCRIPT_PATH)) statuses.push(response.status());
    });
    await page.goto('/about/');
    await expect.poll(() => statuses).toEqual([404]);
    await expect(page.locator('h1')).toBeVisible();
  });
});

declare global {
  interface Window {
    __insights?: { loaded: boolean; disableAutoTrack?: string; sdk?: string };
  }
}
