import { expect, test } from '@playwright/test';
import { bundleChecks, checkNames, type Bundle } from './dependencies/bundle';
import { watchPage } from './support';

/*
 * The libraries in docs/DEPENDENCIES.md that no tool imports yet, so no page
 * of the build contains them. Each is bundled for the browser
 * (e2e/dependencies/bundle.ts), served from the site's own origin on a real
 * page, and called. The page keeps its production headers, so a library that
 * needed eval, a worker the content security policy forbids, a network request
 * or a Node module (other than the `buffer` that Next.js also supplies) would
 * fail here.
 */

const PREFIX = '/__deps/';

/**
 * The policies the site's server sends with every file, so a bundled file is
 * held to the same rules as the site's own: a worker script, for one, must
 * satisfy the page's cross-origin policies, and its own security policy then
 * governs what the worker may load.
 */
const POLICY_HEADER =
  /^(content-security-policy|cross-origin-|x-content-type-options|referrer-policy)/;
let siteHeaders: Record<string, string> = {};
let bundle: Bundle;

// One worker builds the bundle once and runs every check in order; after a
// failure, Playwright starts a fresh worker, which builds again and carries on.
test.describe.configure({ mode: 'default' });
// The page's service worker would take over fetching once it activates, and
// requests it makes are not routed to the bundle below.
test.use({ serviceWorkers: 'block' });

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  bundle = await bundleChecks();
  const site = await request.get('/about/');
  siteHeaders = Object.fromEntries(
    Object.entries(site.headers()).filter(([name]) => POLICY_HEADER.test(name)),
  );
});

test('nothing in the dependency checks needs Node or eval', () => {
  expect(bundle.problems).toEqual([]);
});

for (const name of checkNames()) {
  test(`${name} loads and works under the production content security policy`, async ({ page }) => {
    await page.route(`**${PREFIX}**`, (route) => {
      const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(PREFIX.length));
      const body = bundle.files.get(file);
      if (body === undefined) return route.fulfill({ status: 404 });
      return route.fulfill({
        status: 200,
        headers: siteHeaders,
        contentType: file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        body: typeof body === 'string' ? body : Buffer.from(body),
      });
    });
    const watch = watchPage(page);
    const response = await page.goto('/about/');
    expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");

    const outcome = await page.evaluate(async (url) => {
      const violations: string[] = [];
      document.addEventListener('securitypolicyviolation', (event) =>
        violations.push(`${event.violatedDirective} ${event.blockedURI}`),
      );
      type Check = {
        expected: unknown;
        consoleErrors?: RegExp[];
        default: () => Promise<unknown>;
      };
      const check = (await import(url)) as Check;
      return {
        result: await check.default(),
        expected: check.expected,
        // A check may name console errors a browser reports for what it does
        // on purpose, such as a refused password. Nothing else is excused.
        allowed: (check.consoleErrors ?? []).map((pattern) => pattern.source),
        violations,
      };
    }, `${PREFIX}${name}.js`);

    expect(outcome.result).toEqual(outcome.expected);
    expect(outcome.violations).toEqual([]);
    const allowed = outcome.allowed.map((source) => new RegExp(source));
    expect(
      watch.problems.filter(
        (problem) =>
          !(problem.startsWith('console error:') && allowed.some((re) => re.test(problem))),
      ),
      `${name} should produce no errors or off-site requests`,
    ).toEqual([]);
  });
}
