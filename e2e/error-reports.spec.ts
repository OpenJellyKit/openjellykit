import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type Request } from '@playwright/test';
import { expectWithinWeight, OUT, openTool, toolReady, watchScripts } from './support';

/*
 * Error reports are a build-time switch (see `errorReportsFlag` in
 * scripts/lib/error-reports.mjs). This file checks both sides of it, against
 * whichever build is in out/:
 *
 *   pnpm e2e             the default build: no reporting code at all
 *   pnpm e2e:analytics   a build with page-view counting and error reports on
 *
 * Each statement on the privacy page about error reports is held here to what
 * a real report contains, or to what a page does or does not fetch.
 *
 * The reports themselves go to /_reports/errors/, which only the host forwards;
 * the tests answer it in place of the host and read what was posted.
 */

// The service worker fetches a page's scripts itself, past the routes the
// tests set up; the scripts these tests throw from exist only as routes.
test.use({ serviceWorkers: 'block' });

const TUNNEL = '/_reports/errors/';
const CHUNK = /\/_reports\/reporter\.[0-9a-f]{16}\.js$/;
const TOOL = 'text/case-converter';
const WITHHELD = '[message withheld]';

/** True when out/ was built with error reports: the boot script names the chunk. */
const reportingBuild = /\/_reports\/reporter\.[0-9a-f]{16}\.js/.test(
  readFileSync(path.join(OUT, 'index.html'), 'utf8'),
);

type Envelope = {
  header: Record<string, unknown>;
  item: Record<string, unknown>;
  event: Record<string, unknown>;
  raw: string;
};

function readEnvelope(raw: string): Envelope {
  const [header, item, event] = raw
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { header: header!, item: item!, event: event!, raw };
}

/**
 * Answers the report address in place of the host and records everything:
 * each report posted, each fetch of the reporting chunk, and every request the
 * page makes, so that one to another origin would show.
 */
async function watchReports(page: Page) {
  const reports: Envelope[] = [];
  const posts: Request[] = [];
  const chunks: string[] = [];
  const requests: string[] = [];
  page.on('request', (request) => {
    requests.push(request.url());
    if (CHUNK.test(new URL(request.url()).pathname)) chunks.push(request.url());
  });
  await page.route(`**${TUNNEL}`, async (route) => {
    posts.push(route.request());
    reports.push(readEnvelope(route.request().postData() ?? ''));
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"x"}' });
  });
  return { reports, posts, chunks, requests };
}

/**
 * Automated browsers never report (the boot script checks `navigator.webdriver`).
 * Every test but the one about that makes this page look like a person's.
 */
async function asAPerson(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', {
      configurable: true,
      get: () => false,
    });
  });
}

/**
 * Throws from a script on the site's own origin, as a bug in one of its
 * chunks would: the statement is served as /_test/throw-<hash>.js (with a
 * query and a fragment on its address, which a report must not carry) and
 * loaded with a script tag. The same statement is the same script, so it
 * throws from the same place every time.
 */
async function throwFromPage(page: Page, statement: string) {
  const name = `/_test/throw-${createHash('sha1').update(statement).digest('hex').slice(0, 12)}.js`;
  await page.route(`**${name}*`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: statement }),
  );
  await page.evaluate(
    (src) =>
      new Promise<void>((resolve) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = script.onerror = () => {
          script.remove();
          resolve();
        };
        document.head.append(script);
      }),
    `${name}?secret-query=1#secret-fragment`,
  );
}

/** Waits long enough for a report that is not coming to have arrived. */
async function settle(page: Page) {
  await page.waitForTimeout(1500);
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

test.describe('error reports are off in this build', () => {
  test.skip(reportingBuild, 'this build has error reports switched on');

  test('no reporting code is in the build output', () => {
    // The licences page and its notice files credit the library by name; that
    // is text about it, not its code. The service worker names /_reports/ in
    // every build, as a path it must never answer for.
    const exempt = /^(licenses|notices)\/|^sw\.js$/;
    const offenders = builtFiles(OUT, /\.(html|js|txt)$/)
      .filter((file) => !exempt.test(path.relative(OUT, file)))
      .filter((file) =>
        /_reports\/|@sentry|sentry_key|ingest\.[a-z.]*sentry/.test(readFileSync(file, 'utf8')),
      );
    expect(offenders.map((file) => path.relative(OUT, file))).toEqual([]);
    expect(readdirSync(OUT)).not.toContain('_reports');
  });

  test('an uncaught error sends nothing and loads nothing', async ({ page }) => {
    const { posts, chunks } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    await throwFromPage(page, 'throw new Error("boom")');
    await settle(page);
    expect(posts).toEqual([]);
    expect(chunks).toEqual([]);
    expect(await page.evaluate(() => '__errorReports' in window)).toBe(false);
  });

  test('the privacy page and settings say so', async ({ page }) => {
    await page.goto('/privacy/');
    await expect(page.locator('[data-error-reports="off"]')).toContainText(
      'does not send error reports',
    );
    await page.goto('/settings/');
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Error reports', exact: true })).toHaveCount(0);
  });
});

test.describe('error reports are on in this build', () => {
  test.skip(!reportingBuild, 'this build has error reports switched off (run pnpm e2e:analytics)');

  test('an uncaught error on a tool page posts one bare report to this site, and nothing else leaves', async ({
    page,
  }) => {
    const { reports, posts, chunks, requests } = await watchReports(page);
    await asAPerson(page);
    await page.goto(`/${TOOL}/?campaign=secret-query#state=secret-fragment`);
    await toolReady(page);
    await page.getByRole('textbox', { name: 'Text', exact: true }).fill('my typed secret words');
    await page.getByRole('combobox', { name: 'Convert to' }).selectOption('snake');

    await throwFromPage(
      page,
      `throw new TypeError('Could not read "holiday-photo.jpg" for jane.doe@example.com at ' + location.href)`,
    );
    await expect.poll(() => reports.length).toBe(1);
    await settle(page);
    expect(reports).toHaveLength(1);
    expect(chunks).toHaveLength(1);

    const origin = new URL(page.url()).origin;
    const bare = `${origin}/${TOOL}/`;
    const { header, item, event, raw } = reports[0]!;

    // Posted to this site's own address, with no cookie and no other origin involved.
    expect(posts[0]!.method()).toBe('POST');
    expect(posts[0]!.url()).toBe(`${origin}${TUNNEL}`);
    expect(await posts[0]!.headerValue('cookie')).toBeNull();
    for (const url of requests) {
      if (/^(blob|data):/.test(url)) continue;
      expect(new URL(url).origin, url).toBe(origin);
    }

    // Everything in it, and nothing else (privacy page, "This is everything in it").
    expect(item).toEqual({ type: 'event' });
    expect(Object.keys(event).sort()).toEqual(
      [
        'event_id',
        'exception',
        'level',
        'platform',
        'release',
        'request',
        'sdk',
        'tags',
        'timestamp',
      ].sort(),
    );
    expect(event.request).toEqual({ url: bare });
    // The message is not on the list of those that cannot hold typed text, so
    // it is withheld, and the report says so (privacy page).
    expect(event.tags).toEqual({ tool: TOOL, message_withheld: 'true' });
    expect(event.release).toMatch(/^[0-9a-f]{40}$/);
    // When it happened, and a random id for the report (privacy page).
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
    expect(event.timestamp).toEqual(expect.any(Number));
    const values = (event.exception as { values: Record<string, unknown>[] }).values;
    expect(values).toHaveLength(1);
    expect(Object.keys(values[0]!).sort()).toEqual(['stacktrace', 'type', 'value']);
    expect(values[0]!.type).toBe('TypeError');
    expect(values[0]!.value).toBe(WITHHELD);
    const frames = (values[0]!.stacktrace as { frames: Record<string, unknown>[] }).frames;
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(
        Object.keys(frame).every((key) => ['filename', 'lineno', 'colno', 'in_app'].includes(key)),
      ).toBe(true);
      expect(frame.filename).toMatch(new RegExp(`^${origin}/_test/throw-[0-9a-f]{12}\\.js$`));
      expect(frame.lineno).toEqual(expect.any(Number));
    }
    // The name and version of the reporting code, and a request not to record an IP address.
    const sdk = event.sdk as { name: string; version: string; settings?: { infer_ip?: string } };
    expect(sdk.name).toMatch(/browser/);
    expect(sdk.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(sdk.settings?.infer_ip).toBe('never');
    expect(Object.keys(header).sort()).toEqual(['dsn', 'event_id', 'sdk', 'sent_at']);

    // Never sent: what was typed, the query, the fragment, the file name, the address.
    for (const secret of [
      'my typed secret',
      'secret-query',
      'campaign',
      'secret-fragment',
      'holiday',
      'jane',
      'example.com',
      'snake',
      'ip_address',
      'breadcrumbs',
      'user',
      'cookie',
    ]) {
      expect(raw.toLowerCase(), secret).not.toContain(secret.toLowerCase());
    }
  });

  test('a page on which nothing goes wrong fetches no reporting code', async ({ page }) => {
    const scripts = watchScripts(page);
    const { posts, chunks } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    await page.waitForLoadState('networkidle');
    expectWithinWeight(`/${TOOL}/`, scripts);
    await page.getByRole('textbox', { name: 'Text', exact: true }).fill('nothing goes wrong');
    await page.getByRole('link', { name: 'Home' }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForLoadState('networkidle');

    expect(await page.evaluate(() => '__errorReports' in window)).toBe(true);
    expect(chunks).toEqual([]);
    expect(scripts.urls.filter((script) => script.startsWith('/_reports/'))).toEqual([]);
    expect(posts).toEqual([]);
    scripts.dispose();
  });

  test('switched off in Settings, nothing is recorded and the reporting code is never fetched', async ({
    page,
  }) => {
    const { posts, chunks } = await watchReports(page);
    await asAPerson(page);
    await page.goto('/settings/');
    const toggle = page.getByRole('switch', { name: 'Send error reports' });
    await expect(toggle).toBeChecked();
    // Touch where the device has it; the keyboard everywhere else.
    if (test.info().project.use.hasTouch) {
      await toggle.tap();
    } else {
      await toggle.focus();
      await page.keyboard.press('Space');
    }
    await expect(toggle).not.toBeChecked();

    await openTool(page, TOOL);
    await throwFromPage(page, 'throw new Error("after switching off")');
    await settle(page);
    expect(chunks).toEqual([]);
    expect(posts).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __errorReports?: { held: unknown[] } }).__errorReports?.held
            .length,
      ),
    ).toBe(0);

    // And on again, from the same switch: the next error is reported.
    await page.goto('/settings/');
    await page.getByRole('switch', { name: 'Send error reports' }).click();
    await openTool(page, TOOL);
    await throwFromPage(page, 'throw new Error("after switching on")');
    await expect.poll(() => posts.length).toBe(1);
  });

  test("expected failures and errors that are not the site's own are never sent", async ({
    page,
  }) => {
    const { reports, chunks } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);

    // A ToolError, a thrown string and a rejection with no error: nothing to
    // trace, so the reporting code is not even fetched.
    await throwFromPage(
      page,
      'var e = new Error("Could not read holiday.pdf"); e.name = "ToolError"; throw e;',
    );
    await throwFromPage(page, 'throw "jane"');
    await throwFromPage(page, 'Promise.reject({ secret: "jane" })');
    await settle(page);
    expect(chunks).toEqual([]);

    // A script from somewhere that is not one of the site's own addresses
    // (as an extension's would be) is traced to it, and dropped.
    await page.evaluate(() => {
      const script = document.createElement('script');
      script.src = URL.createObjectURL(
        new Blob(['throw new Error("from elsewhere")'], { type: 'text/javascript' }),
      );
      document.head.append(script);
    });
    await expect.poll(() => chunks.length).toBe(1);
    await settle(page);
    expect(reports.map((report) => report.raw)).toEqual([]);
  });

  test('a value the browser copies into its own message is not sent', async ({ page }) => {
    const { reports } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    // What each engine says here differs; some repeat the value unquoted.
    for (const statement of [
      'BigInt("my typed secret words")',
      'new RegExp("my typed secret (")',
      'new Intl.DateTimeFormat("en", { timeZone: "My Typed Secret" })',
      'new URL("my typed secret words")',
    ]) {
      await throwFromPage(page, statement);
    }
    await expect.poll(() => reports.length).toBe(4);
    await settle(page);
    for (const { raw, event } of reports) {
      expect(raw.toLowerCase()).not.toContain('secret');
      expect((event.exception as { values: { value: string }[] }).values[0]!.value).toBe(WITHHELD);
      expect(event.tags).toEqual({ tool: TOOL, message_withheld: 'true' });
    }
  });

  test('a value a built-in function was handed is not sent, though it reads like a name', async ({
    page,
  }) => {
    const { reports } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    // V8 copies the string unquoted ("mytypedsecret is not a function"), which
    // matches the list; the built-in is the newest frame, so it is withheld.
    // Reflect.construct leaves no frame, so "<name> is not a constructor" is
    // not on the list at all.
    for (const statement of [
      'Object.groupBy([1], "mytypedsecret")',
      'Map.groupBy([1], "mytypedsecret")',
      'new Uint8Array(1).map("mytypedsecret")',
      'Reflect.construct("mytypedsecret", [])',
    ]) {
      await throwFromPage(page, statement);
    }
    await expect.poll(() => reports.length).toBe(4);
    await settle(page);
    for (const { raw, event } of reports) {
      expect(raw.toLowerCase()).not.toContain('secret');
      expect((event.exception as { values: { value: string }[] }).values[0]!.value).toBe(WITHHELD);
      expect(event.tags).toEqual({ tool: TOOL, message_withheld: 'true' });
    }
  });

  test('a message on the list is sent as the browser wrote it, with quoted names replaced', async ({
    page,
  }) => {
    const { reports } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    await throwFromPage(page, 'var thing; thing.missingProperty;');
    await throwFromPage(page, 'notDefinedAnywhere();');
    await expect.poll(() => reports.length).toBe(2);
    await settle(page);
    const sent = reports.map(({ event }) => ({
      value: (event.exception as { values: { value: string }[] }).values[0]!.value,
      tags: event.tags,
    }));
    // Each engine's own wording: V8, SpiderMonkey, JavaScriptCore.
    expect([
      "Cannot read properties of undefined (reading '[text]')",
      'can\'t access property "[text]", thing is undefined',
      "undefined is not an object (evaluating '[text]')",
    ]).toContain(sent[0]!.value);
    expect([
      'notDefinedAnywhere is not defined',
      "Can't find variable: notDefinedAnywhere",
    ]).toContain(sent[1]!.value);
    for (const { tags } of sent) expect(tags).toEqual({ tool: TOOL });
  });

  test('at most five reports leave a page load, and the same error only once', async ({ page }) => {
    const { reports } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    // Messages on the list, so that each report can be told apart by its text.
    await throwFromPage(page, 'throw new Error("same is not defined")');
    await expect.poll(() => reports.length).toBe(1);
    await throwFromPage(page, 'throw new Error("same is not defined")');
    for (let index = 0; index < 8; index += 1) {
      await throwFromPage(page, `throw new Error("distinct${index} is not defined")`);
    }
    await expect.poll(() => reports.length).toBe(5);
    await settle(page);
    expect(reports).toHaveLength(5);
    const messages = reports.map(
      ({ event }) => (event.exception as { values: { value: string }[] }).values[0]!.value,
    );
    expect(messages.filter((message) => message === 'same is not defined')).toHaveLength(1);
    // The id is made anew for each report.
    expect(new Set(reports.map(({ event }) => event.event_id)).size).toBe(5);
  });

  test('nothing is sent while offline, or kept to be sent later', async ({ page, context }) => {
    const { reports, chunks } = await watchReports(page);
    await asAPerson(page);
    await openTool(page, TOOL);
    await context.setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await throwFromPage(page, 'throw new Error("while offline")');
    await settle(page);
    expect(chunks).toEqual([]);
    await context.setOffline(false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
    await throwFromPage(page, 'throw new Error("back online")');
    await expect.poll(() => reports.length).toBe(1);
    await settle(page);
    expect(reports).toHaveLength(1);
    expect(reports[0]!.raw).not.toContain('while offline');
  });

  test('an automated browser sends nothing', async ({ page }) => {
    const { posts, chunks } = await watchReports(page);
    await openTool(page, TOOL);
    await throwFromPage(page, 'throw new Error("from a robot")');
    await settle(page);
    expect(chunks).toEqual([]);
    expect(posts).toEqual([]);
  });

  test('the privacy page says what is sent, and Settings has the switch', async ({ page }) => {
    await page.goto('/privacy/');
    const statement = page.locator('[data-error-reports="on"]');
    await expect(statement).toContainText('/_reports/errors/');
    await expect(statement).toContainText('an error-reporting service');
    // Every field the report test above finds is named in the list.
    const list = page.locator('#error-reports ~ ul').first();
    for (const field of [
      'the kind of error',
      'matches a fixed list of browser error templates that cannot carry any text or numbers you typed',
      'is replaced by [message withheld] and the report is marked as withheld',
      'all it says about the error is its kind and where it happened',
      'where in the site\u2019s own code it happened',
      'the address of the page, cut off before any',
      'which tool was open',
      'when it happened, and a random number that tells one report from another',
      'the version of the site, and the name and version of the reporting code',
    ]) {
      await expect(list).toContainText(field);
    }
    await page.goto('/settings/');
    await expect(page.getByRole('heading', { name: 'Error reports', exact: true })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Send error reports' })).toBeChecked();
  });
});
