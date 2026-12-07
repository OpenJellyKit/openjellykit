import { expect, test, type Locator, type Page } from '@playwright/test';
import { siteConfig } from '../src/site.config';
import { appReady, atRest, expectNoSidewaysScroll, toolReady, watchPage } from './support';

/*
 * The site chrome around the tools (header, search palette, home search, tool
 * grids, saved lists), in every browser project: the Chromium desktop and
 * phone projects, desktop Safari's engine, the same engine on an iPhone, and
 * Firefox. Where a device has no keyboard or no mouse, a test asks the page
 * what it is (the same media query the styles use) and checks what that
 * device should get.
 */

const DIALOG = { name: 'Search tools' } as const;

/** A touch screen with no mouse: the `touch:` variant in globals.css. */
function isTouchScreen(page: Page): Promise<boolean> {
  return page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches);
}

/** The header's search button that is showing at this width. */
function trigger(page: Page): Locator {
  return page.locator('[data-palette-trigger] >> visible=true');
}

/** Taps on a touch project, clicks elsewhere. */
async function press(page: Page, x: number, y: number): Promise<void> {
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function openFromTrigger(page: Page): Promise<Locator> {
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  const input = page.getByRole('dialog', DIALOG).getByRole('combobox');
  await expect(input).toBeFocused();
  return input;
}

/** A keydown as an input method sends it while it is composing text. */
async function composingKey(input: Locator, key: string): Promise<void> {
  await input.evaluate((element, name) => {
    element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: name,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, key);
}

test.describe('search palette', () => {
  // A service worker would answer for the routes below; the page would load as if they were not there.
  test.use({ serviceWorkers: 'block' });

  test('the field takes focus within the tap or click that opens it', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    // The results code has never loaded on this page. An iPhone raises its
    // keyboard only for a field focused inside the tap itself, so the field
    // must have focus before the click handler returns.
    const focused = await page.evaluate(() => {
      const button = Array.from(
        document.querySelectorAll<HTMLElement>('[data-palette-trigger]'),
      ).find((element) => element.getClientRects().length > 0);
      button?.click();
      const active = document.activeElement;
      return active?.getAttribute('role') === 'combobox' && !!active.closest('dialog[open]');
    });
    expect(focused).toBe(true);
    await expect(page.getByRole('dialog', DIALOG)).toBeVisible();
  });

  test('what is typed while the results load lands in the field', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    // Hold every script from here on: the results code loads on first opening.
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    const held: string[] = [];
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      held.push(route.request().url());
      await scriptsMayLoad;
      await route.continue();
    });

    await page.keyboard.press('Control+k');
    await page.keyboard.type('zip');
    const dialog = page.getByRole('dialog', DIALOG);
    const input = dialog.getByRole('combobox');
    await expect(input).toHaveValue('zip');
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await expect(dialog.getByRole('option')).toHaveCount(0);

    release();
    await page.unrouteAll({ behavior: 'wait' });
    await expect(dialog.getByRole('option').first()).toContainText(/zip/i);
    await input.press('Enter');
    await expect(page).toHaveURL(/zip/);
  });

  for (const route of ['Escape', 'the close button', 'the shortcut', 'the backdrop'] as const) {
    test(`closing with ${route} gives focus back to the search button`, async ({ page }) => {
      await page.goto('/about/');
      await appReady(page);
      await openFromTrigger(page);
      const dialog = page.getByRole('dialog', DIALOG);

      if (route === 'Escape') await page.keyboard.press('Escape');
      else if (route === 'the shortcut') await page.keyboard.press('Control+k');
      else if (route === 'the close button') {
        const box = await dialog.getByRole('button', { name: 'Close search' }).boundingBox();
        expect(box).not.toBeNull();
        await press(page, box!.x + box!.width / 2, box!.y + box!.height / 2);
      } else {
        const viewport = page.viewportSize()!;
        await press(page, 4, viewport.height - 4);
      }

      await expect(dialog).toBeHidden();
      await expect(trigger(page)).toBeFocused();
    });
  }

  test('closing gives focus back to the field the palette was opened from', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    const home = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await home.focus();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', DIALOG).getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(home).toBeFocused();
  });

  test('Enter while an input method is composing does not open a result', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    const input = await openFromTrigger(page);
    await input.fill('qr');
    const dialog = page.getByRole('dialog', DIALOG);
    const first = dialog.getByRole('option').first();
    await expect(first).toContainText('QR Code Generator');

    await composingKey(input, 'ArrowDown');
    await composingKey(input, 'Enter');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(first).toHaveAttribute('aria-selected', 'true');

    await input.press('Enter');
    await expect(page).toHaveURL(/\/social\/qr-code-generator\/$/);
  });

  test('results are grouped, and each group is named to assistive technology', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    const input = await openFromTrigger(page);
    const dialog = page.getByRole('dialog', DIALOG);
    await expect(
      dialog.getByRole('group', { name: 'Browse' }).getByRole('option', { name: /PDF/ }).first(),
    ).toBeVisible();

    await input.fill('merge pdf');
    await expect(
      dialog.getByRole('group', { name: 'Tools' }).getByRole('option').first(),
    ).toContainText('Merge PDF');
  });

  test('the number of results is announced at every width', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    const input = await openFromTrigger(page);
    await input.fill('pdf');
    // getByRole leaves out anything hidden from assistive technology, as a
    // live region inside a display: none footer would be.
    await expect(page.getByRole('dialog', DIALOG).getByRole('status')).toHaveText(/^\d+ results?$/);
  });

  test('the page behind stays where it was while the palette is open', async ({
    page,
    browserName,
    isMobile,
  }) => {
    await page.goto('/');
    await appReady(page);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);

    // By shortcut: focusing the header's button would scroll the page by itself.
    await page.keyboard.press('Control+k');
    const input = page.getByRole('dialog', DIALOG).getByRole('combobox');
    await expect(input).toBeFocused();
    await input.fill('e');
    const dialog = page.getByRole('dialog', DIALOG);
    await expect(dialog.getByRole('option').nth(6)).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      'hidden',
    );

    // Mobile WebKit in Playwright has no wheel; the lock above is what holds there.
    if (!(browserName === 'webkit' && isMobile)) {
      const list = await dialog.getByRole('listbox').boundingBox();
      await page.mouse.move(list!.x + list!.width / 2, list!.y + list!.height / 2);
      await page.mouse.wheel(0, 4000);
      const viewport = page.viewportSize()!;
      await page.mouse.move(viewport.width / 2, viewport.height - 4);
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(600);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(600);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      'visible',
    );
  });

  test('what is typed after a slash, before the page has started, lands in the field', async ({
    page,
  }) => {
    let release!: () => void;
    const scriptsMayLoad = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.*\.js$/, async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/privacy/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);

    await page.keyboard.press('/');
    await page.keyboard.type('zip');
    release();
    await page.unrouteAll({ behavior: 'wait' });
    const input = page.getByRole('dialog', DIALOG).getByRole('combobox');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('zip');
    await page.keyboard.type(' f');
    await expect(input).toHaveValue('zip f');
  });

  test('a slash pressed as soon as the page shows opens the palette', async ({ page }) => {
    await page.goto('/privacy/');
    await page.keyboard.press('/');
    await expect(page.getByRole('dialog', DIALOG)).toBeVisible();
    await expect(page.getByRole('dialog', DIALOG).getByRole('combobox')).toBeFocused();
  });
});

test.describe('touch screens', () => {
  test('keyboard hints show only where there is a keyboard', async ({ page }) => {
    const viewport = page.viewportSize()!;
    // Landscape on a phone is wide enough for the desktop search field.
    if (viewport.width < viewport.height) {
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
    }
    await page.goto('/');
    await appReady(page);
    const touch = await isTouchScreen(page);
    expect(touch, 'touch projects are touch screens').toBe(!!test.info().project.use.hasTouch);

    const wideTrigger = page.getByRole('banner').locator('[data-palette-trigger]').first();
    const slashHint = page.getByText('anywhere to search');
    const input = await openFromTrigger(page);
    const dialog = page.getByRole('dialog', DIALOG);
    const close = dialog.getByRole('button', { name: 'Close search' });
    const esc = close.getByText('esc');
    const hints = dialog.getByText('to move');

    if (touch) {
      await expect(input).toBeFocused();
      await expect(esc).toBeHidden();
      await expect(close.locator('svg')).toBeVisible();
      // 44 CSS px, give or take the rounding to device pixels at a fractional pixel ratio.
      // Measured once the palette has finished opening: it grows into place.
      await atRest(page);
      const box = await close.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(43.5);
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
      await expect(hints).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(wideTrigger).toBeVisible();
      await expect(wideTrigger.locator('kbd').first()).toBeHidden();
      await expect(slashHint).toBeHidden();
    } else {
      await expect(esc).toBeVisible();
      await expect(close.locator('svg')).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(wideTrigger.locator('kbd').first()).toBeVisible();
    }
  });
});

test.describe('home search', () => {
  // The service worker would answer from its own cache, out of the routes' reach.
  test.use({ serviceWorkers: 'block' });

  test('Enter with nothing typed goes nowhere', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.focus();
    await page.waitForLoadState('networkidle');
    await search.press('Enter');
    await search.fill('   ');
    await search.press('ArrowDown');
    await search.press('Enter');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/$/);
    await expect(search).toBeFocused();
  });

  test('Enter while an input method is composing does not open a result', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.fill('qr');
    const first = page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first();
    await expect(first).toContainText('QR Code Generator');
    await composingKey(search, 'Enter');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/$/);
    await search.press('Enter');
    await expect(page).toHaveURL(/\/social\/qr-code-generator\/$/);
  });

  test('after the index fails to load, typing again tries again', async ({ page }) => {
    await page.route(/search-index\.json/, (route) => route.abort('internetdisconnected'));
    await page.goto('/');
    await appReady(page);
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.fill('pdf');
    const error = page.getByRole('alert').filter({ hasText: 'Search could not load' });
    await expect(error).toBeVisible();

    await page.unrouteAll({ behavior: 'wait' });
    await search.fill('merge pdf');
    await expect(error).toBeHidden();
    await expect(
      page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first(),
    ).toContainText('Merge PDF');
  });

  test('search fields take what is typed literally', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    const home = page.getByRole('combobox', { name: /Search \d+ tools/ });
    const palette = page.locator('dialog').getByRole('combobox', { includeHidden: true });
    for (const field of [home, palette]) {
      await expect(field).toHaveAttribute('autocorrect', 'off');
      await expect(field).toHaveAttribute('autocapitalize', 'none');
      await expect(field).toHaveAttribute('spellcheck', 'false');
    }
  });
});

test.describe('saved lists', () => {
  const tools = [
    { id: 'text/word-counter', title: 'Word & Character Counter' },
    { id: 'code/base64', title: 'Base64 Encoder & Decoder' },
    { id: 'calc/unit-converter', title: 'Unit Converter' },
  ];

  async function seed(page: Page, list: 'favorites' | 'recents') {
    await page.addInitScript(
      ([key, value]) => {
        if (!sessionStorage.getItem('seeded')) {
          localStorage.setItem(key!, value!);
          sessionStorage.setItem('seeded', '1');
        }
      },
      [`${siteConfig.storagePrefix}.${list}`, JSON.stringify(tools)],
    );
  }

  test('removing a favorite moves focus to the next, the previous, then the heading', async ({
    page,
  }) => {
    await seed(page, 'favorites');
    await page.goto('/favorites/');
    const remove = (title: string) =>
      page.getByRole('button', { name: `Remove ${title} from favorites` });

    await remove(tools[1]!.title).focus();
    await page.keyboard.press('Enter');
    await expect(remove(tools[1]!.title)).toHaveCount(0);
    await expect(remove(tools[2]!.title)).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(remove(tools[2]!.title)).toHaveCount(0);
    await expect(remove(tools[0]!.title)).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(page.getByText('No favorites yet')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('clearing recent tools moves focus to the heading', async ({ page }) => {
    await seed(page, 'recents');
    await page.goto('/recent/');
    await page.getByRole('button', { name: 'Clear recent tools' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Nothing here yet')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });
});

test.describe('page frame', () => {
  // Pages and prefetches come from the network here, not from a service worker's cache.
  test.use({ serviceWorkers: 'block' });

  test('the empty cells of a short last row in a tool grid are clear', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    let checked = 0;
    for (const path of ['/calc/', '/files/', '/data/', '/business/', '/code/']) {
      await page.goto(path);
      const results = await page.locator('main ul.grid').evaluateAll((lists) =>
        lists.flatMap((list) => {
          const items = Array.from(list.children) as HTMLElement[];
          if (items.length === 0) return [];
          const last = items[items.length - 1]!;
          last.scrollIntoView({ block: 'center' });
          const box = last.getBoundingClientRect();
          // A last cell that reaches the edge of the grid leaves no empty cell beside it: the
          // row is full, or the cell spans it (a category's shortcuts do, see CategoryPage).
          if (list.getBoundingClientRect().right - box.right < box.width / 2) return [];
          const hit = document.elementFromPoint(
            box.right + box.width / 2,
            box.top + box.height / 2,
          );
          return [{ clear: hit === list, background: getComputedStyle(list).backgroundColor }];
        }),
      );
      for (const result of results) {
        expect(result.clear, `${path}: an empty cell shows the grid itself`).toBe(true);
        expect(result.background, `${path}: the grid is not painted`).toBe('rgba(0, 0, 0, 0)');
      }
      checked += results.length;
    }
    expect(checked, 'at least one grid with a short last row').toBeGreaterThan(0);
  });

  test('with forced colours, only the section you are in is outlined, and no chip moves', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'forced colours are emulated in Chromium only');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/pdf/');
    const chips = page.locator('a.cat-chip');
    const read = () =>
      chips.evaluateAll((links) =>
        links.map((link) => {
          const style = getComputedStyle(link);
          return {
            current: link.getAttribute('aria-current') === 'page',
            width: link.getBoundingClientRect().width,
            border: style.borderTopWidth,
            outline: style.outlineStyle,
          };
        }),
      );
    const plain = await read();
    expect(plain.filter((chip) => chip.current)).toHaveLength(1);

    await page.emulateMedia({ forcedColors: 'active' });
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    const forced = await read();
    // Forced colours paint even a transparent border, so no chip may wear one: the outline marks it.
    for (const chip of forced) {
      expect(chip.border).toBe('0px');
      expect(chip.outline).toBe(chip.current ? 'solid' : 'none');
    }
    expect(forced.map((chip) => chip.width)).toEqual(plain.map((chip) => chip.width));
  });

  test('the header fits a 230 px wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 230, height: 640 });
    await page.goto('/text/word-counter/');
    await expectNoSidewaysScroll(page, 'header at 230 px');
    const logo = await page.getByRole('banner').getByRole('link').first().boundingBox();
    const search = await trigger(page).boundingBox();
    expect(logo!.x + logo!.width).toBeLessThan(search!.x);
  });

  test('the Apple touch icon is opaque to every edge', async ({ page }) => {
    await page.goto('/about/');
    const pixels = await page.evaluate(async () => {
      const response = await fetch('/apple-touch-icon.png');
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const last = bitmap.width - 1;
      const middle = Math.floor(bitmap.width / 2);
      const points = [
        [0, 0],
        [last, 0],
        [0, last],
        [last, last],
        [middle, 0],
        [0, middle],
        [middle, last],
        [last, middle],
      ];
      return {
        size: [bitmap.width, bitmap.height],
        points: points.map(([x, y]) => Array.from(context.getImageData(x!, y!, 1, 1).data)),
      };
    });
    expect(pixels.size).toEqual([180, 180]);
    for (const [r, g, b, a] of pixels.points) {
      expect(a).toBe(255);
      // The mark's teal, #0b7c78, give or take colour management.
      expect(Math.abs(r! - 0x0b) + Math.abs(g! - 0x7c) + Math.abs(b! - 0x78)).toBeLessThan(12);
    }
  });

  test('the browser bar colour follows the theme the visitor chose', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    const state = () =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        color: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
      }));
    const colors = { light: '#fbfaf7', dark: '#0f1217' } as Record<string, string>;

    for (let turn = 0; turn < 2; turn++) {
      const before = await state();
      await page.getByRole('button', { name: 'Switch between light and dark theme' }).click();
      await expect.poll(async () => (await state()).theme).not.toBe(before.theme);
      const after = await state();
      expect(after.color).toBe(colors[after.theme!]);
      // From the first paint too, before the app starts.
      await page.reload();
      expect(await state()).toEqual(after);
    }
  });

  test('leaving a page while links prefetch reports no errors', async ({ page }) => {
    const watch = watchPage(page);
    // Links prefetch when they take focus. Leave each page as its prefetches
    // start, so several are still in flight: WebKit reports each one it
    // cancels. Whether one is caught mid-flight is a race, so try a few pages.
    for (const path of ['/', '/image/image-resizer/', '/', '/text/']) {
      await page.goto(path);
      await appReady(page);
      let started = 0;
      let leave!: () => void;
      const prefetching = new Promise<void>((resolve) => (leave = resolve));
      const onRequest = (request: { url(): string }) => {
        if (new URL(request.url()).searchParams.has('_rsc') && ++started === 1) leave();
      };
      page.on('request', onRequest);
      const links = page.getByRole('link');
      const count = Math.min(await links.count(), 20);
      for (let index = 0; index < count; index++) {
        void links
          .nth(index)
          .focus()
          .catch(() => undefined);
      }
      await prefetching;
      await page.goto('/about/');
      page.off('request', onRequest);
      await expect(page.locator('h1')).toBeVisible();
    }
    watch.assertClean('pages left with prefetches in flight');
  });
});

test.describe('tool host', () => {
  test.use({ serviceWorkers: 'block' });

  test('Try again moves focus to the tool, not the top of the page', async ({ page, request }) => {
    const path = '/code/json-formatter/';
    const html = await (await request.get(path)).text();
    const initial = new Set(
      [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1]!),
    );
    // Everything the page asks for after its own scripts is the tool's code.
    await page.route(/\/_next\/static\/chunks\/.*\.js$/, (route) => {
      const { pathname } = new URL(route.request().url());
      return initial.has(pathname) ? route.continue() : route.abort('internetdisconnected');
    });
    await page.goto(path);
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 30_000 });

    await page.unrouteAll({ behavior: 'wait' });
    await retry.focus();
    await page.keyboard.press('Enter');
    await toolReady(page);
    await expect(page.locator('section[data-tool]')).toBeFocused();
  });

  test('coming back to a tool already loaded shows it without its placeholder', async ({
    page,
  }) => {
    const first = 'code/json-formatter';
    await page.goto(`/${first}/`);
    await toolReady(page);
    await appReady(page);
    // Another tool, reached by a link on the page: a navigation in the page.
    const link = page
      .locator(`main a[href^="/code/"][href$="/"]:not([href="/code/"]):not([href="/${first}/"])`)
      .first();
    const href = (await link.getAttribute('href')) ?? '';
    await link.click();
    await expect(page).toHaveURL(new RegExp(href));
    await expect(
      page.locator(`section[data-tool="${href.slice(1, -1)}"] [data-tool-ready]`),
    ).toBeAttached({ timeout: 30_000 });

    await page.evaluate((id) => {
      const record = { placeholders: 0 };
      Object.assign(window, { __back: record });
      new MutationObserver(() => {
        if (document.querySelector(`section[data-tool="${id}"] [data-tool-loading]`)) {
          record.placeholders += 1;
        }
      }).observe(document.body, { childList: true, subtree: true });
    }, first);
    await page.goBack();
    await expect(page.locator(`section[data-tool="${first}"] [data-tool-ready]`)).toBeAttached();
    const placeholders = await page.evaluate(
      () => (window as unknown as { __back: { placeholders: number } }).__back.placeholders,
    );
    expect(placeholders, 'the placeholder shown on the way back').toBe(0);
  });
});
