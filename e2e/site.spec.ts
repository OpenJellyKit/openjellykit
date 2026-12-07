import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { allTools, openTool, watchPage } from './support';

/** A Content-Security-Policy header as directive name -> its sources, spaces normalised. */
function directives(header: string): Map<string, string> {
  return new Map(
    header
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name!.toLowerCase(), sources.join(' ')]),
  );
}

/** Option `index` is the one chosen: selected, and the one the input points at. */
async function expectChosen(input: Locator, options: Locator, index: number): Promise<void> {
  const chosen = options.nth(index);
  await expect(chosen).toHaveAttribute('aria-selected', 'true');
  const id = await chosen.getAttribute('id');
  expect(id, 'each option has an id').toBeTruthy();
  await expect(input).toHaveAttribute('aria-activedescendant', id!);
  for (let other = 0; other < Math.min(await options.count(), 4); other += 1) {
    if (other !== index) await expect(options.nth(other)).toHaveAttribute('aria-selected', 'false');
  }
}

/** The tool title a search result shows, without its description. */
async function optionTitle(option: Locator): Promise<string> {
  return (await option.locator('span.block').first().textContent())?.trim() ?? '';
}

/** The `href` of every link a locator matches. */
function hrefs(links: Locator): Promise<string[]> {
  return links.evaluateAll((found) => found.map((link) => link.getAttribute('href') ?? ''));
}

/** A page that runs no script: what it shows is what the server sent, as a crawler reads it. */
async function scriptlessPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  return context.newPage();
}

test.describe('security headers', () => {
  test('pages are served with CSP and cross-origin policies, and still work', async ({ page }) => {
    const watch = watchPage(page);
    const response = await page.goto('/');
    const headers = response?.headers() ?? {};
    // Whole directives, not substrings: "connect-src 'self' https:" contains "connect-src 'self'".
    const policy = directives(headers['content-security-policy'] ?? '');
    expect(policy.get('default-src')).toBe("'self'");
    expect(policy.get('connect-src')).toBe("'self' blob: data:");
    expect(policy.get('script-src')).toBe("'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:");
    expect(policy.get('object-src')).toBe("'none'");
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(headers['x-content-type-options']).toBe('nosniff');
    watch.assertClean('home');
  });

  test('the policy blocks requests to other origins', async ({ page }) => {
    // A rejected fetch proves nothing: a cross-origin POST is sent and then
    // rejected for want of CORS headers. What counts is that nothing leaves.
    const leaked: string[] = [];
    await page.route('https://example.com/**', async (route) => {
      leaked.push(route.request().url());
      await route.fulfill({ status: 204 });
    });
    await page.goto('/');
    const violated = await page.evaluate(async () => {
      const violation = new Promise<string>((resolve) =>
        document.addEventListener('securitypolicyviolation', (event) =>
          resolve(event.effectiveDirective),
        ),
      );
      await fetch('https://example.com/collect', { method: 'POST', body: 'secret' }).catch(
        () => undefined,
      );
      return Promise.race([
        violation,
        new Promise<string>((resolve) => setTimeout(() => resolve('no violation'), 2000)),
      ]);
    });
    expect(violated).toBe('connect-src');
    expect(leaked).toEqual([]);
  });
});

test.describe('indexing', () => {
  test('is off by default: noindex meta and a disallow-all robots.txt', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto('/code/json-formatter/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Disallow: \/\s*$/m);
  });

  test('static metadata files are served with the right types', async ({ request }) => {
    const expectations: [string, RegExp][] = [
      ['/sitemap.xml', /xml/],
      ['/manifest.webmanifest', /json/],
      ['/og.png', /image\/png/],
      ['/icon.svg', /svg/],
      ['/apple-touch-icon.png', /image\/png/],
      ['/search-index.json', /json/],
      ['/tools.json', /json/],
      ['/llms.txt', /text\/plain/],
    ];
    for (const [path, type] of expectations) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['content-type'], path).toMatch(type);
    }
    const catalog = (await (await request.get('/tools.json')).json()) as {
      version: number;
      toolCount: number;
      primaryToolCount: number;
      shortcutCount: number;
      categories: unknown[];
      tools: { id: string }[];
    };
    expect(catalog.version).toBe(1);
    expect(catalog.toolCount).toBe(catalog.tools.length);
    expect(catalog.primaryToolCount + catalog.shortcutCount).toBe(catalog.toolCount);
    expect(catalog.categories).toHaveLength(12);
    expect(catalog.tools.some((tool) => tool.id === 'media/video-merger')).toBe(true);

    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).toContain('/tools.json');

    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('/tools/');
    expect(sitemap).toContain('/code/json-formatter/');
    expect(sitemap).toContain('/pdf/');
  });

  test('the home page carries rich structured data, visible FAQ and working ?q= search', async ({
    page,
  }) => {
    await page.goto('/');
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const types = blocks.flatMap((text) => {
      const data = JSON.parse(text) as { '@graph'?: { '@type': string }[]; '@type'?: string };
      const nodes = Array.isArray(data['@graph']) ? data['@graph'] : [data];
      return nodes.map((entry) => entry['@type']);
    });
    expect(types).toEqual(
      expect.arrayContaining(['Organization', 'WebSite', 'WebApplication', 'ItemList', 'FAQPage']),
    );

    // SearchAction target /?q=... pre-populates and opens results.
    await page.goto('/?q=merge+pdf');
    await expect(page.getByRole('combobox', { name: /Search \d+ tools/ })).toHaveValue('merge pdf');
    await expect(
      page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first(),
    ).toContainText('Merge PDF');
  });
});

test.describe('tool pages', () => {
  test('carry SEO metadata and structured data', async ({ page }) => {
    await page.goto('/code/json-formatter/');
    await expect(page).toHaveTitle(/^JSON Formatter & Validator · /);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /Format, minify and validate JSON/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/code\/json-formatter\/$/,
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og\.png/);

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const types = blocks.flatMap((text) => {
      const data = JSON.parse(text) as
        { '@graph'?: { '@type': string }[]; '@type'?: string } | { '@type': string }[];
      const nodes = Array.isArray(data)
        ? data
        : Array.isArray(data['@graph'])
          ? data['@graph']
          : [data];
      return nodes.map((entry) => entry['@type']);
    });
    expect(types).toEqual(
      expect.arrayContaining(['Organization', 'WebApplication', 'BreadcrumbList', 'FAQPage']),
    );
  });

  test('show related tools, how it works and questions', async ({ page }) => {
    await page.goto('/code/json-formatter/');
    const related = page.getByRole('complementary', { name: 'Related tools' });
    await expect(related.getByRole('link', { name: /CSV to JSON Converter/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible();
    const question = page.getByText('Will large numbers be changed?');
    await question.click();
    await expect(page.getByText(/copied from your input character for character/)).toBeVisible();
  });

  test('load only their own code', async ({ page }) => {
    const scripts = new Map<string, string>();
    page.on('response', async (response) => {
      const url = response.url();
      if (!/\/_next\/static\/.*\.js$/.test(url) || !response.ok()) return;
      scripts.set(url, await response.text().catch(() => ''));
    });

    await openTool(page, 'code/json-formatter');
    await page.waitForLoadState('networkidle');
    const loaded = [...scripts.values()].join('\n');
    // Its own logic arrived...
    expect(loaded).toContain('Valid JSON:');
    // ...but no other tool's code, and none of the heavy libraries.
    expect(loaded).not.toContain('PDFDocument');
    expect(loaded).not.toContain('That is not valid Base64');
    expect(loaded).not.toContain('delimitersToGuess');
    // The search index is not fetched until search is used.
    expect([...scripts.keys()].some((url) => url.includes('search-index'))).toBe(false);
  });
});

test.describe('search', () => {
  test('the index is fetched on demand, not on page load', async ({ page }) => {
    const indexRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('search-index.json')) indexRequests.push(request.url());
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(indexRequests).toHaveLength(0);

    await page.getByRole('combobox', { name: /Search \d+ tools/ }).focus();
    await expect.poll(() => indexRequests.length).toBe(1);
  });

  test('the home search finds tools and navigates with the keyboard', async ({ page }) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.fill('merge');
    const results = page.getByRole('listbox', { name: 'Matching tools' });
    const options = results.getByRole('option');
    await expect(options.first()).toContainText('Merge PDF');
    await expect.poll(() => options.count()).toBeGreaterThan(1);
    // The arrows move the choice, and Enter opens the one chosen, not just the first.
    await search.press('ArrowDown');
    await expectChosen(search, options, 1);
    await search.press('ArrowUp');
    await expectChosen(search, options, 0);
    await search.press('ArrowDown');
    const second = await optionTitle(options.nth(1));
    await search.press('Enter');
    await expect(page.locator('h1')).toHaveText(second);

    await page.goto('/');
    await search.fill('merge');
    await expect(options.first()).toContainText('Merge PDF');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/pdf\/merge-pdf\/$/);
    await expect(page.locator('h1')).toHaveText('Merge PDF');
  });

  test('tolerates typos and understands synonyms', async ({ page }) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    const first = page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first();

    await search.fill('jsn formater');
    await expect(first).toContainText('JSON Formatter');
    await search.fill('compress photo');
    await expect(first).toContainText('Image Compressor');
    await search.fill('combine documents');
    await expect(first).toContainText('Merge PDF');
    await search.fill('unzip');
    await expect(first).toContainText('Zip Extractor');
    await search.fill('zzzzqqq');
    await expect(page.getByText('Nothing matches “zzzzqqq”.').first()).toBeVisible();
    await expect(page.getByRole('option', { name: /Browse all categories/ })).toBeVisible();
  });

  test('the command palette opens with a shortcut and is keyboard operable', async ({ page }) => {
    await page.goto('/about/');
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search tools' });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('combobox');
    await expect(input).toBeFocused();

    // With no query it offers the categories to browse.
    await expect(dialog.getByRole('option', { name: /PDF & Documents/ })).toBeVisible();

    // A query with several results, so the arrows have somewhere to go.
    await input.fill('merge');
    const options = dialog.getByRole('option');
    await expect(options.first()).toContainText('Merge PDF');
    await expect.poll(() => options.count()).toBeGreaterThan(1);
    await expectChosen(input, options, 0);
    await input.press('ArrowDown');
    await expectChosen(input, options, 1);
    await input.press('ArrowUp');
    await expectChosen(input, options, 0);
    await input.press('ArrowDown');
    const second = await optionTitle(options.nth(1));
    await input.press('Enter');
    await expect(page.locator('h1')).toHaveText(second);
    await expect(dialog).toBeHidden();
  });

  test('the palette closes with Escape and opens with slash', async ({ page }) => {
    await page.goto('/privacy/');
    await page.keyboard.press('/');
    const dialog = page.getByRole('dialog', { name: 'Search tools' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('a shortcut pressed before the scripts arrive still opens the palette', async ({ page }) => {
    // Hold every script, as a slow connection would, until the keys are pressed.
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/privacy/', { waitUntil: 'domcontentloaded' });
    // The inline boot script has run (it sets the theme); the app has not.
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);

    await page.keyboard.press('/');
    const dialog = page.getByRole('dialog', { name: 'Search tools' });
    await expect(dialog).toBeHidden();
    release();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox')).toBeFocused();
  });

  test('an early shortcut the visitor moved on from stays closed', async ({ page }) => {
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);

    await page.keyboard.press('/');
    const field = page.locator('main input').first();
    await field.click();
    await page.keyboard.type('json');
    release();
    await page.waitForFunction(
      () => (window as unknown as Record<string, unknown>).__earlyPalette === undefined,
    );
    // Give a wrongly opened palette time to load its code and show.
    await page.waitForLoadState('networkidle');
    await page.keyboard.type('xyz');
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeHidden();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('jsonxyz');
  });

  test('Escape before the scripts arrive cancels an early shortcut', async ({ page }) => {
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/privacy/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);

    await page.keyboard.press('/');
    await page.keyboard.press('Escape');
    release();
    await page.waitForFunction(
      () => (window as unknown as Record<string, unknown>).__earlyPalette === undefined,
    );
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeHidden();
  });

  test('Ctrl+K pressed early from inside a field still opens the palette', async ({ page }) => {
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);

    await page.locator('main input').first().click();
    await page.keyboard.press('Control+k');
    release();
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeVisible();
  });

  test.describe('with no service worker', () => {
    // Routing cannot see a request the service worker answers, and the worker takes
    // control of the page as soon as it has installed, earlier or later depending on load.
    test.use({ serviceWorkers: 'block' });

    test('the palette opens at once and its results arrive with their code, however late', async ({
      page,
    }) => {
      await page.goto('/privacy/');
      // The app has taken over the shortcuts from the boot script.
      await page.waitForFunction(
        () => (window as unknown as Record<string, unknown>).__earlyPalette === undefined,
      );

      // From here on, hold any script the page asks for: the palette is loaded on demand.
      const held: string[] = [];
      let release!: () => void;
      const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
        held.push(route.request().url());
        await scriptsMayLoad;
        await route.continue();
      });

      await page.keyboard.press('/');
      await expect.poll(() => held.length).toBeGreaterThan(0);
      // The window and its field are part of the page; only the results wait for code.
      const dialog = page.getByRole('dialog', { name: 'Search tools' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('combobox')).toBeFocused();
      await expect(dialog.getByRole('option')).toHaveCount(0);
      release();
      await expect(dialog.getByRole('option', { name: /PDF & Documents/ })).toBeVisible();
    });
  });

  test('the header search button opens the palette', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('banner')
      .getByRole('button', { name: /Search tools/ })
      .click();
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeVisible();
  });
});

test.describe('search code that fails to load', () => {
  // The service worker would answer from its own cache; this is about a
  // visitor it does not cover yet (first visit, or a chunk a deploy removed).
  test.use({ serviceWorkers: 'block' });

  async function cutCode(page: Page) {
    await page.route(/\/_next\/static\/chunks\/|search-index/, (route) =>
      route.abort('internetdisconnected'),
    );
  }

  test('the home search says so inline, keeps the page and retries on the next focus', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const heading = await page.locator('h1').textContent();
    await cutCode(page);

    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.click();
    await search.fill('pdf');
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText(
      'Search could not load. Check your connection and try again.',
    );
    await expect(page.locator('h1')).toHaveText(heading ?? '');
    await expect(search).toBeVisible();
    expect(errors).toEqual([]);

    await page.unrouteAll({ behavior: 'wait' });
    await search.blur();
    await search.focus();
    await expect(
      page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first(),
    ).toBeVisible();
  });

  test('the command palette says so in its window and retries on the next opening', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/about/');
    await page.waitForLoadState('networkidle');
    await cutCode(page);

    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search tools' });
    await expect(dialog.getByRole('alert')).toHaveText(
      'Search could not load. Check your connection and try again.',
    );
    await expect(page.locator('h1')).not.toHaveText(/couldn.t load/);
    expect(errors).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.unrouteAll({ behavior: 'wait' });
    await page.keyboard.press('Control+k');
    await expect(dialog.getByRole('combobox')).toBeFocused();
    // The field is always there; the results arriving is what proves the retry.
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(dialog.getByRole('option').first()).toBeVisible();
  });
});

test.describe('favorites and recents', () => {
  test('a favorite is remembered and can be removed', async ({ page }) => {
    await openTool(page, 'calc/unit-converter');
    const favorite = page.getByRole('button', { name: 'Favorite' });
    await expect(favorite).toHaveAttribute('aria-pressed', 'false');
    await favorite.click();
    await expect(page.getByRole('button', { name: 'Favorited' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.goto('/favorites/');
    await expect(page.getByRole('link', { name: /Unit Converter/ })).toBeVisible();

    await page.goto('/');
    await expect(
      page
        .getByRole('region', { name: 'Your tools' })
        .getByRole('link', { name: 'Unit Converter' }),
    ).toBeVisible();

    await page.goto('/favorites/');
    await page.getByRole('button', { name: 'Remove Unit Converter from favorites' }).click();
    await expect(page.getByText('No favorites yet')).toBeVisible();
  });

  test('recently opened tools are listed newest first', async ({ page }) => {
    await page.goto('/recent/');
    await expect(page.getByText('Nothing here yet')).toBeVisible();

    await openTool(page, 'text/word-counter');
    await openTool(page, 'code/base64');
    await page.goto('/recent/');
    const links = page.locator('main ul').first().getByRole('link');
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toContainText('Base64 Encoder & Decoder');
    await expect(links.nth(1)).toContainText('Word & Character Counter');
  });

  test('when the browser refuses to save, a favorite lasts the visit and the person is told once', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
    });
    // Opening a tool records it as recent, which the browser refuses at once.
    await openTool(page, 'calc/unit-converter');
    const notice = page.getByText(
      'This browser would not let the site save your favorites, recent tools and settings on this device. Changes last until you close or reload this page.',
    );
    await expect(notice).toBeVisible();
    await page.getByRole('button', { name: 'Favorite' }).click();
    await expect(page.getByRole('button', { name: 'Favorited' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Told once: the refused favorite does not bring a second notice.
    expect(await notice.count()).toBeLessThanOrEqual(1);
  });
});

test.describe('theme', () => {
  // A service worker would answer the script requests itself, out of the page's routes' reach.
  test.use({ serviceWorkers: 'block' });

  /** Holds back every script the app ships, leaving only what is inline in the page. */
  async function withoutAppScripts(page: Page): Promise<void> {
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
  }

  test('follows the system by default and never flashes the wrong theme', async ({
    page,
    colorScheme,
  }) => {
    // Set by the inline boot script, before the page renders. With the app's
    // own scripts held back, nothing else can set it, and the attribute is
    // read once, not waited for: hydration would set it too, but too late.
    await withoutAppScripts(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(await page.locator('html').getAttribute('data-theme')).toBe(colorScheme ?? 'light');
  });

  test('the toggle switches theme and the choice persists', async ({ page, colorScheme }) => {
    const other = colorScheme === 'dark' ? 'light' : 'dark';
    await page.goto('/');
    const canvasBefore = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    await page.getByRole('button', { name: 'Switch between light and dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', other);
    const canvasAfter = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    expect(canvasAfter).not.toBe(canvasBefore);

    // The saved choice applies before first paint, from the boot script alone.
    await withoutAppScripts(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await page.locator('html').getAttribute('data-theme')).toBe(other);
  });

  test('settings offers an explicit choice and can erase local data', async ({ page }) => {
    await page.goto('/settings/');
    await page.getByText('Dark', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByText('Light', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.getByRole('switch', { name: 'Reduce motion' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');

    await page.getByRole('button', { name: 'Erase local data' }).click();
    await page.getByRole('button', { name: 'Yes, erase it' }).click();
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys).toEqual([]);
  });
});

test.describe('navigation', () => {
  test('unknown addresses get a helpful 404 page', async ({ page }) => {
    const response = await page.goto('/this-does-not-exist/');
    expect(response?.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('That page is not on the bench');
    await expect(page.getByRole('combobox', { name: /Search \d+ tools/ })).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'PDF & Documents' }),
    ).toBeVisible();
  });

  test('category pages list their tools and mark the current category', async ({ page }) => {
    await page.goto('/code/');
    await expect(page.locator('h1')).toHaveText('Developer');
    await expect(
      page
        .getByRole('navigation', { name: 'Categories', exact: true })
        .getByRole('link', { name: 'Developer' }),
    ).toHaveAttribute('aria-current', 'page');
    await page
      .getByRole('main')
      .getByRole('link', { name: /Regex Tester/ })
      .click();
    await expect(page).toHaveURL(/\/code\/regex-tester\/$/);
  });

  test('a category page sorts its tools into task sections, each with a jump link', async ({
    page,
  }) => {
    await page.goto('/image/');
    const jump = page.getByRole('navigation', { name: 'Jump to a task' });
    const targets = await jump
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    // Three to six task groups, then the shortcuts.
    expect(targets.length).toBeGreaterThanOrEqual(4);
    expect(targets.length).toBeLessThanOrEqual(7);
    expect(targets.at(-1)).toBe('#presets');
    expect(new Set(targets).size).toBe(targets.length);

    // Every jump link names a section of the page, in the order the sections come, and its
    // count is the number of cards in that section.
    const sections = await page.locator('main section[id]').evaluateAll((found) =>
      found.map((section) => ({
        id: section.id,
        heading: section.querySelector('h2')?.textContent ?? '',
        cards: section.querySelectorAll(':scope > ul > li').length,
      })),
    );
    expect(sections.map((section) => `#${section.id}`)).toEqual(targets);
    for (const section of sections.slice(0, -1)) {
      expect(section.heading, section.id).not.toBe('');
      expect(section.cards, section.id).toBeGreaterThanOrEqual(2);
      await expect(jump.locator(`a[href="#${section.id}"]`)).toHaveText(
        `${section.heading}${section.cards}`,
      );
      await expect(page.locator(`section#${section.id}`)).toContainText(`${section.cards} tools`);
    }
    await expect(page.getByRole('heading', { level: 2, name: 'Convert & compress' })).toBeVisible();
    await expect(page.getByRole('main').locator('.label-caps').first()).toHaveText(
      /^\d+ tools · \d+ shortcuts$/,
    );
  });

  test('a jump link brings its section to the top, clear of the header', async ({ page }) => {
    await page.goto('/image/');
    const jump = page.getByRole('navigation', { name: 'Jump to a task' });
    for (const [name, id] of [
      [/^Quick shortcuts/, 'presets'],
      [/^Resize, crop & rotate/, 'resize'],
    ] as const) {
      const link = jump.getByRole('link', { name });
      if (test.info().project.use.hasTouch) await link.tap();
      else await link.click();
      await expect(page).toHaveURL(new RegExp(`/image/#${id}$`));
      const heading = page.locator(`section#${id} h2`);
      await expect(heading).toBeInViewport();
      const { top, headerBottom, height } = await heading.evaluate((element) => ({
        top: element.getBoundingClientRect().top,
        headerBottom: document.querySelector('header')?.getBoundingClientRect().bottom ?? 0,
        height: window.innerHeight,
      }));
      expect(top, `#${id} is below the header`).toBeGreaterThanOrEqual(headerBottom);
      expect(top, `#${id} is in the top half of the screen`).toBeLessThan(height / 2);
    }
  });

  test('every category lists its own tools as cards and every preset as a shortcut, without script', async ({
    browser,
    baseURL,
  }) => {
    test.slow();
    const page = await scriptlessPage(browser, baseURL);
    const tools = allTools();
    const categories = [...new Set(tools.map((tool) => tool.id.split('/')[0]!))];
    expect(categories).toHaveLength(12);
    for (const category of categories) {
      const mine = tools.filter((tool) => tool.id.startsWith(`${category}/`));
      const primary = mine.filter((tool) => !tool.presetOf).map((tool) => `/${tool.id}/`);
      const presets = mine.filter((tool) => tool.presetOf).map((tool) => `/${tool.id}/`);
      await page.goto(`/${category}/`);

      // The cards of the task sections: every tool of the category's own, once, and no preset.
      const cards = await hrefs(page.locator('main section[id]:not(#presets) > ul > li > a'));
      expect(cards.toSorted(), `${category}: cards`).toEqual(primary.toSorted());

      // The shortcuts: every preset route of the category, once, as a link in the HTML.
      const chips = await hrefs(page.locator('#presets ul ul a'));
      expect(chips.toSorted(), `${category}: shortcuts`).toEqual(presets.toSorted());
      await expect(page.locator('#presets'), category).toHaveCount(presets.length > 0 ? 1 : 0);
      await expect(
        page.getByRole('navigation', { name: 'Jump to a task' }).locator('a[href="#presets"]'),
        category,
      ).toHaveCount(presets.length > 0 ? 1 : 0);

      // Each shelf is headed by the tool its shortcuts open.
      const shelves = await page.locator('#presets > ul > li').evaluateAll((items) =>
        items.map((item) => ({
          host: item.querySelector('h3 a')?.getAttribute('href') ?? '',
          presets: [...item.querySelectorAll(':scope ul a')].map(
            (a) => a.getAttribute('href') ?? '',
          ),
        })),
      );
      for (const shelf of shelves) {
        for (const preset of shelf.presets) {
          const entry = mine.find((tool) => `/${tool.id}/` === preset);
          expect(`/${entry?.presetOf}/`, `${preset} sits under its host`).toBe(shelf.host);
        }
      }

      // The structured data still names every route, own tools and presets alike.
      const listed = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((blocks) =>
          blocks.flatMap((block) => {
            const data = JSON.parse(block.textContent ?? '{}') as {
              '@graph'?: {
                '@type'?: string;
                mainEntity?: { itemListElement?: { url: string }[] };
              }[];
            };
            return (data['@graph'] ?? [])
              .filter((node) => node['@type'] === 'CollectionPage')
              .flatMap((node) => node.mainEntity?.itemListElement ?? [])
              .map((item) => new URL(item.url).pathname);
          }),
        );
      expect(listed.toSorted(), `${category}: JSON-LD`).toEqual(
        [...primary, ...presets].toSorted(),
      );
    }
    await page.context().close();
  });

  test('the all-tools directory links every route without script, presets as shortcuts', async ({
    browser,
    baseURL,
  }) => {
    const page = await scriptlessPage(browser, baseURL);
    const tools = allTools();
    await page.goto('/tools/');
    const cards = await hrefs(page.locator('main section[id] > ul > li > a'));
    const chips = await hrefs(page.locator('main section[id] > div ul a'));
    expect(cards.toSorted()).toEqual(
      tools
        .filter((tool) => !tool.presetOf)
        .map((tool) => `/${tool.id}/`)
        .toSorted(),
    );
    expect(chips.toSorted()).toEqual(
      tools
        .filter((tool) => tool.presetOf)
        .map((tool) => `/${tool.id}/`)
        .toSorted(),
    );
    // A preset is listed under the category its own address is in.
    const misplaced = await page
      .locator('main section[id]')
      .evaluateAll((sections) =>
        sections.flatMap((section) =>
          [...section.querySelectorAll('ul a')]
            .map((a) => a.getAttribute('href') ?? '')
            .filter((href) => !href.startsWith(`/${section.id}/`)),
        ),
      );
    expect(misplaced).toEqual([]);
    await page.context().close();
  });

  test('links prefetch on keyboard focus, not on sight', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/pdf/merge-pdf/')) {
        requests.push(request.url());
      }
    });
    await page.goto('/pdf/');
    await page.waitForLoadState('networkidle');
    expect(requests).toEqual([]);

    await page
      .getByRole('main')
      .getByRole('link', { name: /Merge PDF/ })
      .focus();
    await expect.poll(() => requests.length).toBeGreaterThan(0);
  });

  test('a skip link is the first thing a keyboard user reaches', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
  });
});
