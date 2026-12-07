import { expect, test, type Locator, type Page } from '@playwright/test';
import { siteConfig } from '../src/site.config';
import {
  appReady,
  dropOn,
  launcher,
  launcherRegion,
  pasteText,
  suggestions,
  textFile,
  toolOf,
  transferOf,
  type TestFile,
} from './file-support';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  makePdf,
  makePng,
  toolReady,
  watchPage,
} from './support';

/*
 * The home page's hero: "Drop anything", a dashed well to drop into, with the
 * search field docked under it in the same card. It is the first thing a person
 * can do on the page, and it answers in place: a file, a paste, a pick or a
 * query each get their tools directly under it, with no dialog and without
 * leaving the page.
 *
 * Every state is held on a phone (390 by 844) and on a desktop (1440 by 900),
 * by pointer, by touch and from the keyboard, in every browser project. What
 * the launcher guarantees about a file (nothing sent, nothing stored, every
 * hand-off) is in file-launcher.spec.ts and holds here because it is the same
 * code; with no connection, in offline.spec.ts.
 *
 * A real drag from the desktop cannot be automated: the events are built in
 * the page with real File objects (see file-support).
 */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const PDF = 'application/pdf';
const pdf = async (name = 'report.pdf', pages = 2): Promise<TestFile> => ({
  name,
  mimeType: PDF,
  buffer: await makePdf(pages),
});
const png = (name = 'photo.png'): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(320, 200),
});

const hero = (page: Page) => page.locator('[data-hero]');
const card = (page: Page) => hero(page).locator('[data-hero-card]');
// "Drop anything" with a pointer, "Open anything" on a touch screen: one line, two wordings.
const invitation = (page: Page) => hero(page).locator('p', { hasText: 'Drop anything' });
const well = (page: Page) => hero(page).locator('[data-drop-well]');
const search = (page: Page) => page.getByRole('combobox', { name: /Search \d+ tools/ });
const results = (page: Page) => page.getByRole('listbox', { name: 'Matching tools' });
const chooseButton = (page: Page) => hero(page).getByRole('button', { name: 'Choose a file' });
// In the card: a file's answer, drawn under it, has a "Paste" of its own.
const pasteButton = (page: Page) => card(page).getByRole('button', { name: 'Paste', exact: true });
const surface = (page: Page) => page.locator('#file-drop');
const tray = (page: Page) =>
  page.getByRole('button', { name: /ready\. Open the file launcher\.$/ });

async function press(locator: Locator, touch: boolean) {
  if (touch) await locator.tap();
  else await locator.click();
}

/** The size the brief names for this kind of device. Firefox and desktop projects get the desktop. */
async function open(page: Page, isMobile: boolean): Promise<{ width: number; height: number }> {
  const size = isMobile ? PHONE : DESKTOP;
  await page.setViewportSize(size);
  await page.goto('/');
  await appReady(page);
  return size;
}

/** Holds files over the window, as a drag in progress does, until the returned function is called. */
async function holdOver(page: Page, files: readonly TestFile[]): Promise<() => Promise<void>> {
  await appReady(page);
  const dataTransfer = await transferOf(page, files);
  await page.evaluate((transfer) => {
    const fire = () =>
      document.body.dispatchEvent(
        new DragEvent('dragover', { dataTransfer: transfer, bubbles: true, cancelable: true }),
      );
    fire();
    (window as unknown as { held: number }).held = window.setInterval(fire, 100);
  }, dataTransfer);
  return async () => {
    await page.evaluate(() => window.clearInterval((window as unknown as { held: number }).held));
    await dataTransfer.dispose();
  };
}

async function chooseFromHero(
  page: Page,
  files: readonly TestFile[],
  touch = false,
): Promise<void> {
  await appReady(page);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    press(chooseButton(page), touch),
  ]);
  await chooser.setFiles([...files]);
}

/**
 * The accessibility scan, from the top of the page. An answer scrolls the page
 * to itself, which can leave a button of the hero half under the header that
 * stays at the top of every page; the scan would take that for a small target.
 */
async function scan(page: Page, context: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectAccessible(page, context);
}

/** Waits for the answer and its rows to finish arriving. */
const settled = (locator: Locator) =>
  locator.evaluate((element) =>
    Promise.all(
      element.getAnimations({ subtree: true }).map((animation) => animation.finished),
    ).then(() => undefined),
  );

test.describe('at rest', () => {
  test('the first words invite a drop, and the first screen holds the whole hero', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    const watch = watchPage(page);
    const size = await open(page, isMobile);

    await expect(invitation(page)).toBeVisible();
    // Nothing can be dragged in on a touch screen, so the same line does not say "drop" there.
    await expect(invitation(page).locator('span:visible')).toHaveText(
      hasTouch ? 'Open anything' : 'Drop anything',
    );
    await expect(hero(page)).toContainText('We’ll figure out what it is.');
    await expect(hero(page)).toContainText('Files stay on this device. Nothing is uploaded.');
    // The page's heading and the words under the card are the ones the site is found by.
    await expect(page.locator('h1')).toHaveText(`${siteConfig.tagline}.`);
    await expect(page).toHaveTitle(`${siteConfig.name}: ${siteConfig.tagline}`);
    await expect(page.locator('h1')).toBeInViewport();

    // The invitation, both buttons and the field, without scrolling.
    for (const part of [invitation(page), chooseButton(page), pasteButton(page), search(page)]) {
      const box = await part.boundingBox();
      expect(box, 'drawn').not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
    // And in that order: the heading, the invitation, the buttons, then the field.
    const order = await Promise.all(
      [page.locator('h1'), invitation(page), chooseButton(page), search(page)].map(
        async (part) => (await part.boundingBox())!.y,
      ),
    );
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    // It is drawn as a place to drop: a dashed well, with the invitation and the buttons in it.
    await expect(well(page)).toHaveCSS('border-top-style', 'dashed');
    await expect(well(page).getByRole('button')).toHaveCount(2);
    // The shortcut beside "Paste" is for a keyboard: not shown on a touch screen.
    await expect(pasteButton(page).locator('kbd').first()).toBeVisible({ visible: !hasTouch });

    // Targets a thumb can hit (allow half-pixel tolerance for Firefox subpixel rounding of 44px).
    for (const target of [search(page), chooseButton(page), pasteButton(page)]) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    }
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectNoSidewaysScroll(page, 'home at rest');
    await expectAccessible(page, 'home at rest');
    watch.assertClean('home at rest');
  });

  test('fits a small phone too, where “Choose a file” leads', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone layout');
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    // What a thumb needs is in the first screen; the field is just under it.
    for (const part of [invitation(page), chooseButton(page), pasteButton(page)]) {
      const box = (await part.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(640);
    }
    expect((await search(page).boundingBox())!.y).toBeLessThanOrEqual(640 * 1.25);
    // Nothing can be dragged in on a phone: choosing is the wide, first button.
    const choose = (await chooseButton(page).boundingBox())!;
    const paste = (await pasteButton(page).boundingBox())!;
    expect(choose.x).toBeLessThan(paste.x);
    expect(choose.width).toBeGreaterThan(paste.width);
    await expectNoSidewaysScroll(page, 'home at 360 px');
  });

  test('is in the HTML the server sends, and nothing moves as the page comes alive', async ({
    page,
    isMobile,
  }) => {
    const html = await (await page.request.get('/')).text();
    for (const words of [
      'Drop anything',
      'We’ll figure out what it is.',
      'Choose a file',
      // A few of the formats it takes, files and pasted text alike.
      '>PDF<',
      '>MP4<',
      '>JWT<',
      'Files stay on this device. Nothing is uploaded.',
      'id="home-search"',
    ]) {
      expect(html).toContain(words);
    }

    await page.setViewportSize(isMobile ? PHONE : DESKTOP);
    // Measured before any script has run, then again once everything has.
    await page.goto('/', { waitUntil: 'commit' });
    await expect(card(page)).toBeVisible();
    const places = () =>
      page.evaluate(() =>
        ['[data-hero-card]', '#home-search', '#popular-heading'].map((selector) => {
          const box = document.querySelector(selector)?.getBoundingClientRect();
          return box ? [Math.round(box.x), Math.round(box.y + window.scrollY)] : null;
        }),
      );
    const before = await places();
    await page.waitForLoadState('networkidle');
    await search(page).focus();
    await page.waitForLoadState('networkidle');
    expect(await places()).toEqual(before);
  });

  test('“Paste” is offered only where the browser can read the clipboard', async ({ page }) => {
    await page.goto('/');
    await expect(pasteButton(page)).toBeVisible();

    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'clipboard', { value: undefined });
    });
    await page.reload();
    await expect(chooseButton(page)).toBeVisible();
    await expect(pasteButton(page)).toBeHidden();
  });

  test('the index tabs are whole: a family that does not fit is left out, never cut', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    const tabs = await hero(page)
      .locator('[data-kind-tab]')
      .evaluateAll((all) => {
        const row = all[0]!.parentElement!.getBoundingClientRect();
        return all.map((tab) => {
          const box = tab.getBoundingClientRect();
          return {
            name: tab.textContent,
            shown: box.bottom > row.top + 1 && box.top < row.bottom,
            whole: box.left >= row.left - 0.5 && box.right <= row.right + 0.5,
          };
        });
      });
    const shown = tabs.filter((tab) => tab.shown);
    expect(shown.every((tab) => tab.whole)).toBe(true);
    // The first families are always there; a desktop has room for the first nine.
    expect(shown.slice(0, 4).map((tab) => tab.name)).toEqual(['PDF', 'Images', 'Video', 'Audio']);
    if (!isMobile) expect(shown.map((tab) => tab.name)).toContain('Code');
  });

  test('below it: every category, the popular tools, and what the site can do', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    const categories = page.getByRole('region', { name: 'Browse by category' });
    await expect(categories.getByRole('listitem')).toHaveCount(12);
    await expect(categories.getByRole('listitem').first()).toContainText('PDF & Documents');
    const popular = page.getByRole('region', { name: 'Popular tools' });
    await expect(popular.getByRole('link').first()).toContainText('Merge PDF');
    // The overview a search engine reads, and the questions: both still in the page.
    await expect(page.getByRole('table')).toHaveCount(1);
    await expect(page.getByRole('region', { name: /^Frequently asked questions/ })).toBeVisible();

    // Both come after the hero.
    const tops = await Promise.all(
      [card(page), categories, popular].map(async (part) => (await part.boundingBox())!.y),
    );
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  });
});

test.describe('a file over the window', () => {
  test('the hero rises to meet it and says what it is', async ({ page, isMobile }) => {
    await open(page, isMobile);
    const kind = hero(page).locator('[data-drop-kind]');
    const hint = hero(page).locator('[data-drop-hint]');
    const at = await card(page).boundingBox();

    const release = await holdOver(page, [await pdf()]);
    await expect(surface(page)).toBeVisible();
    // The words arrive with the file layer, a moment into the first drag.
    await expect(kind).toHaveText('A PDF.');
    await expect(hint).toHaveText('Drop it to see what you can do.');
    await expect(kind).toBeVisible();
    await expect(kind.locator('xpath=..')).toHaveCSS('opacity', '1');
    await expect(invitation(page).locator('xpath=..')).toHaveCSS('opacity', '0');
    // Its tab is the one that comes up.
    await expect(hero(page).locator('[data-kind-tab][data-on]')).toHaveText('PDF');
    // It grows where it stands: nothing around it is laid out again.
    await expect
      .poll(async () => (await card(page).boundingBox())!.width)
      .toBeGreaterThan(at!.width);
    expect(
      await card(page).evaluate((element: HTMLElement) => [
        element.offsetWidth,
        element.offsetHeight,
      ]),
    ).toEqual([Math.round(at!.width), Math.round(at!.height)]);
    // The surface frames the window and says it once more, for a hero scrolled out of sight.
    await expect(surface(page).getByText('Drop anywhere on this page.')).toBeVisible();
    await expect(surface(page).locator('[data-drop-kind]')).toBeHidden();
    // For a pointer only: none of it is read out.
    await expect(kind.locator('xpath=..')).toHaveAttribute('aria-hidden', 'true');
    await release();

    // The drag ends without a drop: back to the invitation.
    await expect(surface(page)).toBeHidden({ timeout: 3000 });
    await expect(invitation(page).locator('xpath=..')).toHaveCSS('opacity', '1');
    await expect(launcher(page)).toHaveCount(0);
  });

  test('names several files, and promises nothing about a kind it cannot tell', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    const kind = hero(page).locator('[data-drop-kind]');
    const hint = hero(page).locator('[data-drop-hint]');

    let release = await holdOver(page, [png('a.png'), png('b.png'), png('c.png')]);
    await expect(kind).toHaveText('3 images.');
    await expect(hint).toHaveText('Drop them to see what you can do.');
    await expect(hero(page).locator('[data-kind-tab][data-on]')).toHaveText('Images');
    await release();
    await expect(surface(page)).toBeHidden({ timeout: 3000 });

    release = await holdOver(page, [png('a.png'), await pdf()]);
    await expect(kind).toHaveText('2 files.');
    await expect(hero(page).locator('[data-kind-tab][data-on]')).toHaveCount(0);
    await release();
    await expect(surface(page)).toBeHidden({ timeout: 3000 });

    // A type the browser does not report: the words the page came with.
    release = await holdOver(page, [textFile('mystery.xyz', 'who knows')]);
    await expect(kind).toHaveText('Drop it here.');
    await expect(hint).toHaveText('You will see everything you can do with it.');
    await release();
  });

  test('on other pages the surface names it, on a tool page it says where it goes', async ({
    page,
  }) => {
    await page.goto('/about/');
    let release = await holdOver(page, [await pdf()]);
    await expect(surface(page).locator('[data-drop-kind]')).toHaveText('A PDF.');
    await expect(surface(page).locator('[data-drop-hint]')).toHaveText(
      'Drop it to see what you can do.',
    );
    await expect(surface(page).getByText('Drop anywhere on this page.')).toBeHidden();
    await release();
    await expect(surface(page)).toBeHidden({ timeout: 3000 });

    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    release = await holdOver(page, [await pdf()]);
    await expect(surface(page).locator('[data-drop-tool]')).toHaveText('Drop to use in Merge PDF');
    await expect(surface(page).locator('[data-drop-kind]')).toBeHidden();
    await expect(surface(page).getByText('Or drop here to see every tool')).toBeVisible();
    await release();
  });
});

test.describe('answered in place', () => {
  test('a dropped file: what it is and its best three tools, under the hero', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    const watch = watchPage(page);
    await open(page, isMobile);
    await search(page).fill('merge');
    await expect(results(page).getByRole('option').first()).toBeVisible();

    await dropOn(page, 'h1', [await pdf('annual-report.pdf', 3)]);
    const answer = launcherRegion(page);
    await expect(answer).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with annual-report.pdf?',
    );
    await expect(answer).toContainText('PDF document · PDF 1.7 · ');
    await expect(answer).toHaveAccessibleDescription('Read in this tab only. Nothing is uploaded.');
    const offered = await suggestions(page);
    expect(offered).toHaveLength(3);
    expect(offered).toContain('Compress (Compress PDF)');
    // One answer at a time: the query made way for the file.
    await expect(search(page)).toHaveValue('');
    await expect(results(page).getByRole('option')).toHaveCount(0);

    // In the page, directly under the hero and as wide as it.
    await settled(answer);
    const [above, below] = [await card(page).boundingBox(), await answer.boundingBox()];
    expect(below!.y).toBeGreaterThanOrEqual(above!.y + above!.height);
    expect(below!.y - (above!.y + above!.height)).toBeLessThan(40);
    expect(Math.abs(below!.x - above!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(below!.width - above!.width)).toBeLessThanOrEqual(2);
    // And brought into view, wherever the page was.
    await expect(answer.locator('[data-suggestion="1"]')).toBeInViewport();
    await expectNoSidewaysScroll(page, 'a file answered in the home page');
    await scan(page, 'a file answered in the home page');

    // The chosen row leads into its tool, with the file.
    const first = answer.locator('[data-suggestion="1"]');
    const tool = await toolOf(first);
    await press(first, hasTouch);
    await expect(page).toHaveURL(new RegExp(`/${tool}/$`));
    await expect
      .poll(() =>
        page.locator(`section[data-tool="${tool}"]`).getAttribute('data-handoff-received'),
      )
      .toBe('1');
    await expect(launcher(page)).toHaveCount(0);
    watch.assertClean('dropping a file on the hero and choosing a tool');
  });

  test('a chosen file, all from the keyboard', async ({ page, isMobile }) => {
    await open(page, isMobile);
    const opener = chooseButton(page);
    await opener.focus();
    await expect(opener).toBeFocused();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), opener.press('Enter')]);
    await chooser.setFiles([await pdf('keys.pdf')]);

    // Focus lands on the best tool; the arrows move through the rows, as in a search.
    const answer = launcherRegion(page);
    await expect(answer.locator('[data-suggestion="1"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(answer.locator('[data-suggestion="2"]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(answer.locator('[data-suggestion="1"]')).toBeFocused();

    // "/" is the filter over the tools that fit; Escape clears it, then puts the answer away.
    await page.keyboard.press('/');
    const filter = answer.getByRole('searchbox', { name: 'Filter tools for these files' });
    await expect(filter).toBeFocused();
    await page.keyboard.type('split');
    await expect(answer.locator('[data-found] [data-row]').first()).toContainText('Split');
    await page.keyboard.press('Escape');
    await expect(filter).toHaveValue('');
    await expect(answer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toHaveCount(0);
    // The file is kept, under the header's chip, and focus is back where it started.
    await expect(chooseButton(page)).toBeFocused();
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');

    // The chip brings the answer back in the page; a digit opens that tool.
    await tray(page).press('Enter');
    await expect(answer.locator('[data-suggestion="1"]')).toBeFocused();
    const second = await toolOf(answer.locator('[data-suggestion="2"]'));
    await page.keyboard.press('2');
    await expect(page).toHaveURL(new RegExp(`/${second}/$`));
  });

  test('a file chosen by touch, then closed with its button', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    await open(page, isMobile);
    await chooseFromHero(page, [png('holiday.png')], hasTouch);
    const answer = launcherRegion(page);
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with holiday.png?',
    );
    await expect(answer.locator('[data-suggestion]')).toHaveCount(3);
    await settled(answer);
    // Everything in the answer that can be pressed is big enough to press.
    const small = await answer.locator('a, button, summary, label').evaluateAll((elements) =>
      elements
        .filter((element) => (element as HTMLElement).offsetParent !== null)
        .map((element) => {
          const box = element.getBoundingClientRect();
          return {
            what: element.textContent?.trim().slice(0, 30) || element.getAttribute('aria-label'),
            w: Math.round(box.width),
            h: Math.round(box.height),
          };
        })
        .filter((size) => size.w < 24 || size.h < 24),
    );
    expect(small).toEqual([]);
    const rows = await answer
      .locator('[data-row]')
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(44);
    if (isMobile) {
      // Under a thumb, so are the buttons around the rows.
      for (const name of ['Close', 'Remove holiday.png']) {
        const box = (await answer.getByRole('button', { name }).boundingBox())!;
        expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
      }
    }

    await press(answer.getByRole('button', { name: 'Close' }), hasTouch);
    await expect(launcher(page)).toHaveCount(0);
    await expect(tray(page)).toBeVisible();
    // Nothing was added to history for it: this is the page, not a sheet over it.
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
  });

  test('a query: the tools found, the best three set apart like a file’s', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    await open(page, isMobile);
    await press(search(page), hasTouch);
    await search(page).pressSequentially('pdf to jpg');
    const options = results(page).getByRole('option');
    await expect(options.first()).toContainText('PDF to JPG');
    // In the page under the hero, not floating over it.
    const panel = page.locator('[data-answer="search"]');
    await settled(panel);
    const [above, below] = [await card(page).boundingBox(), await panel.boundingBox()];
    expect(below!.y).toBeGreaterThanOrEqual(above!.y + above!.height);
    expect(Math.abs(below!.x - above!.x)).toBeLessThanOrEqual(1);
    await expect(panel).toHaveCSS('position', 'static');
    // The best three stand out; the rest are a list.
    await expect(results(page).locator('[data-rank]')).toHaveCount(3);
    await expect(options.first()).toHaveAttribute('data-rank', '1');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    expect((await options.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await options.last().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectNoSidewaysScroll(page, 'a query answered in the home page');
    await scan(page, 'a query answered in the home page');

    // The same keys as for a file: the arrows move, Enter opens.
    await search(page).press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await search(page).press('ArrowUp');
    await search(page).press('Enter');
    await expect(page).toHaveURL(/\/pdf\/pdf-to-jpg\/$/);
  });

  test('rows arriving under a resting pointer do not take the highlight from the keys', async ({
    page,
    hasTouch,
  }) => {
    test.skip(hasTouch, 'a mouse');
    // Tall enough that the first results are drawn in view, under the card.
    await page.setViewportSize({ width: DESKTOP.width, height: 1100 });
    await page.goto('/');
    await appReady(page);
    await search(page).focus();
    // The pointer rests where the third result is about to be drawn.
    const under = (await card(page).boundingBox())!;
    const rest = { x: under.x + under.width / 2, y: under.y + under.height + 190 };
    await page.mouse.move(rest.x, rest.y);
    await page.keyboard.type('pdf');
    const options = results(page).getByRole('option');
    await expect(options.nth(3)).toBeVisible();
    await settled(page.locator('[data-answer="search"]'));
    const resting = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="option"]')?.id ?? '',
      rest,
    );
    expect(resting, 'a result is under the pointer').not.toBe('');
    expect(resting).not.toBe(await options.first().getAttribute('id'));
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    // Moving the pointer is a choice: then the row under it is the one.
    await page.mouse.move(rest.x + 6, rest.y + 3);
    await expect(page.locator(`[id="${resting}"]`)).toHaveAttribute('aria-selected', 'true');
  });

  test('a query makes way for a file, and a file for a query', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    await open(page, isMobile);
    await chooseFromHero(page, [await pdf('contract.pdf')], hasTouch);
    await expect(launcherRegion(page)).toBeVisible();

    // Typing is a new question. The file is not thrown away: it waits under the chip.
    await press(search(page), hasTouch);
    await search(page).pressSequentially('json');
    await expect(launcher(page)).toHaveCount(0);
    await expect(results(page).getByRole('option').first()).toBeVisible();
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');
    await expect(search(page)).toBeFocused();

    // The button in the field clears it, by touch as well, and keeps the field.
    await press(page.getByRole('button', { name: 'Clear the search' }), hasTouch);
    await expect(search(page)).toHaveValue('');
    await expect(search(page)).toBeFocused();
    await expect(results(page).getByRole('option')).toHaveCount(0);

    // And the chip brings the file's answer back, in the page.
    await search(page).pressSequentially('json');
    await press(tray(page), hasTouch);
    await expect(launcherRegion(page)).toBeVisible();
    await expect(search(page)).toHaveValue('');
  });

  test('the first thing typed over a file’s answer is never lost', async ({ page, isMobile }) => {
    // The answer is put away by the keystroke that replaces it. Done at the wrong
    // moment, that drew the field again before it had taken the keystroke, and
    // the field came back empty: about one time in five, when the text arrived
    // in one piece (a paste, an autofill, a phone's keyboard) as the field was
    // first focused. Several fresh pages, because it is a matter of timing.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await open(page, isMobile);
      await dropOn(page, 'h1', [await pdf()]);
      await expect(launcherRegion(page).locator('[data-suggestion]')).toHaveCount(3);
      await search(page).fill('merge');
      await expect(launcher(page)).toHaveCount(0);
      await expect(results(page).getByRole('option').first()).toContainText('Merge PDF');
      await expect(search(page)).toHaveValue('merge');
    }
  });

  test('pasted text, and a pasted file', async ({ page, isMobile }) => {
    await open(page, isMobile);
    await page.locator('h1').click();
    expect(await pasteText(page, '{"name":"bench","tools":551}')).toBe(true);
    const answer = launcherRegion(page);
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with this text?',
    );
    await expect(answer).toContainText('Looks like JSON.');
    await expect(answer.locator('[data-suggestion]').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settled(answer);
    await scan(page, 'pasted text answered in the home page');

    // Text pasted into the field is the field's: it is a query.
    await search(page).focus();
    expect(await pasteText(page, 'merge')).toBe(false);
  });
});

test.describe('no dead end', () => {
  test('several files of different kinds can be split, in the page', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    await open(page, isMobile);
    await dropOn(page, 'h1', [
      await pdf('one.pdf'),
      await pdf('two.pdf'),
      png('scan.png'),
      textFile('table.csv', 'a,b\n1,2\n3,4\n', 'text/csv'),
    ]);
    const answer = launcherRegion(page);
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 4 files?',
    );
    await expect(answer.locator('[data-file]')).toHaveCount(isMobile ? 0 : 4);
    await expect(answer.locator('[data-suggestion]').first()).toBeVisible();
    const tabs = answer.getByRole('tablist', { name: 'Which files' });
    await press(tabs.getByRole('tab', { name: '2 PDF documents' }), hasTouch);
    await expect(answer.locator('[data-suggestion][href^="/pdf/merge-pdf/#"]')).toBeVisible();
    await settled(answer);
    await expectNoSidewaysScroll(page, 'a mixed set answered in the home page');
    await scan(page, 'a mixed set answered in the home page');
  });

  test('a kind no tool is made for still gets real options; an empty file is said to be empty', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await dropOn(page, 'h1', [
      { name: 'mystery.xyz', mimeType: '', buffer: Buffer.from([0, 1, 2, 250, 251, 9, 9, 9, 7]) },
    ]);
    const answer = launcherRegion(page);
    await expect(answer).toContainText('Not a type this site recognises. These work on any file.');
    expect((await suggestions(page)).length).toBeGreaterThan(0);

    // Put away first: a file given while an answer is open joins it.
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toHaveCount(0);
    await dropOn(page, 'h1', [textFile('nothing.txt', '')]);
    await expect(answer).toContainText('There is nothing in this file to work on.');
    // Still a way on: other files can be chosen from here.
    await expect(answer.getByText('Add more')).toBeVisible();
  });

  test('an answer with no tool to offer is still brought into view from far down the page', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await dropOn(page, 'footer', [textFile('nothing.txt', '')]);
    const answer = launcherRegion(page);
    await expect(answer).toContainText('There is nothing in this file to work on.');
    await expect(answer.getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('a file that joins an answer from far down the page brings the answer back into view', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await dropOn(page, 'h1', [await pdf()]);
    const answer = launcherRegion(page);
    await expect(answer.locator('[data-suggestion]')).toHaveCount(3);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(answer.getByRole('heading', { level: 2 })).not.toBeInViewport();
    await dropOn(page, 'footer', [png()]);
    await expect(answer.locator('[data-file]')).toHaveCount(2);
    await expect(answer.getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('a search that matches nothing offers the closest and the way to browse', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await search(page).fill('zzzzqqq');
    await expect(page.getByText('Nothing matches “zzzzqqq”.').first()).toBeVisible();
    await expect(
      results(page).getByRole('option', { name: /Browse all categories/ }),
    ).toBeVisible();
    await search(page).press('Escape');
    await expect(search(page)).toHaveValue('');
    await expect(results(page).getByRole('option')).toHaveCount(0);
  });

  test('moving to another page puts the answer away and keeps the file', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await dropOn(page, 'h1', [await pdf('travels.pdf')]);
    await expect(launcherRegion(page)).toBeVisible();
    await page
      .getByRole('region', { name: 'Browse by category' })
      .getByRole('link', { name: /PDF & Documents/ })
      .click();
    await expect(page).toHaveURL(/\/pdf\/$/);
    // Not carried over as a dialog nobody asked for.
    await expect(launcher(page)).toHaveCount(0);
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');
  });
});

test.describe('on a phone with the keyboard up', () => {
  test('what the field finds is on the half of the screen that is left', async ({
    page,
    isMobile,
    hasTouch,
  }) => {
    test.skip(!isMobile, 'a phone layout');
    // A phone's keyboard leaves roughly this much of 844 px.
    const left = 480;
    await page.setViewportSize({ width: 390, height: left });
    await page.goto('/');
    await appReady(page);
    await press(search(page), hasTouch);
    await search(page).pressSequentially('pdf');
    const first = results(page).getByRole('option').first();
    await expect(first).toBeVisible();
    await expect
      .poll(async () => {
        const [field, option] = [await search(page).boundingBox(), await first.boundingBox()];
        return field!.y >= 0 && option!.y + option!.height <= left;
      })
      .toBe(true);
  });
});

test.describe('motion', () => {
  test('nothing moves for a person who asked for less of it', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, isMobile);
    const seconds = (locator: Locator) =>
      locator.evaluate((element) =>
        Math.max(
          ...[element, ...element.querySelectorAll('*')].map((node) => {
            const style = getComputedStyle(node);
            return Math.max(
              parseFloat(style.animationDuration) + parseFloat(style.animationDelay),
              parseFloat(style.transitionDuration) + parseFloat(style.transitionDelay),
            );
          }),
        ),
      );
    const release = await holdOver(page, [await pdf()]);
    await expect(hero(page).locator('[data-drop-kind]')).toHaveText('A PDF.');
    expect(await seconds(hero(page))).toBeLessThan(0.001);
    await release();
    await dropOn(page, 'h1', [await pdf()]);
    await expect(launcherRegion(page).locator('[data-suggestion]')).toHaveCount(3);
    expect(await seconds(launcherRegion(page))).toBeLessThan(0.001);
    await search(page).fill('merge');
    await expect(results(page).getByRole('option').first()).toBeVisible();
    expect(await seconds(page.locator('[data-answer="search"]'))).toBeLessThan(0.001);
  });

  // The page scrolls itself twice: to a file's answer when it reaches below the
  // fold, and on a phone to the field when it is focused. A smooth scroll asked
  // for by script ignores the CSS that stills motion, so it must ask for none.
  for (const setting of ['the device', 'the site'] as const) {
    test(`the page jumps, not glides, to an answer when ${setting} asks for less motion`, async ({
      page,
    }) => {
      if (setting === 'the device') await page.emulateMedia({ reducedMotion: 'reduce' });
      // Chosen in the site's settings, as it is kept: an attribute set by hand
      // on the page is taken away again when the settings are read.
      if (setting === 'the site') {
        await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
          `${siteConfig.storagePrefix}.settings`,
          JSON.stringify({ motion: 'reduce' }),
        ] as const);
      }
      await page.setViewportSize(PHONE);
      await page.goto('/');
      await appReady(page);
      if (setting === 'the site') {
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
      }
      // Every position the page passes through on its way. Wait two animation
      // frames after the page settles at rest before listening, and ignore the
      // starting position itself so a late scroll event from resetting to 0
      // cannot be miscounted as an intermediate stop of the jump.
      const track = () =>
        page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              const host = window as unknown as {
                seen?: Set<number>;
                onTrackedScroll?: () => void;
              };
              if (host.onTrackedScroll) {
                window.removeEventListener('scroll', host.onTrackedScroll);
              }
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const start = Math.round(window.scrollY);
                  const seen = new Set<number>();
                  const onScroll = () => {
                    const y = Math.round(window.scrollY);
                    if (y !== start) seen.add(y);
                  };
                  host.seen = seen;
                  host.onTrackedScroll = onScroll;
                  window.addEventListener('scroll', onScroll);
                  resolve();
                }),
              );
            }),
        );
      const stops = async () => {
        await page.waitForTimeout(600);
        return page.evaluate(() => (window as unknown as { seen: Set<number> }).seen.size);
      };

      await track();
      await search(page).fill('pdf');
      await expect(results(page).getByRole('option').first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await stops()).toBeLessThanOrEqual(1);

      await search(page).fill('');
      await expect(results(page).getByRole('option')).toHaveCount(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
      await track();
      await dropOn(page, 'h1', [await pdf()]);
      await expect(launcherRegion(page).locator('[data-suggestion]')).toHaveCount(3);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await stops()).toBeLessThanOrEqual(1);
    });
  }

  test('what does move is short, and moves only transform and opacity', async ({
    page,
    isMobile,
  }) => {
    await open(page, isMobile);
    await dropOn(page, 'h1', [await pdf()]);
    const answer = launcherRegion(page);
    await expect(answer.locator('[data-suggestion]')).toHaveCount(3);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('[data-hero] *')].flatMap((element) => {
        const style = getComputedStyle(element);
        const total = (durations: string, delays: string) =>
          Math.max(...durations.split(',').map((value) => parseFloat(value))) +
          Math.max(...delays.split(',').map((value) => parseFloat(value)));
        // A spinner turns for as long as the work takes: it is not something arriving.
        const animated = !['none', 'spin', 'pulse'].includes(style.animationName);
        const transition = total(style.transitionDuration, style.transitionDelay);
        const longest = Math.max(
          animated ? total(style.animationDuration, style.animationDelay) : 0,
          transition,
        );
        const properties =
          transition > 0 ? style.transitionProperty.split(',').map((value) => value.trim()) : [];
        return longest > 0
          ? [{ longest, properties, animation: animated ? style.animationName : '' }]
          : [];
      }),
    );
    expect(moving.length).toBeGreaterThan(0);
    // Nothing waits on an animation: the longest, with its delay, is under 400 ms.
    expect(Math.max(...moving.map((entry) => entry.longest))).toBeLessThan(0.4);
    // Layout is never animated: no size, margin or position is in any transition.
    const laidOut = /^(all|width|height|top|left|right|bottom|margin|padding|inset|max-|min-)/;
    expect(
      moving.flatMap((entry) => entry.properties).filter((property) => laidOut.test(property)),
    ).toEqual([]);
    const known = ['answer', 'rise', 'fade', ''];
    expect(moving.map((entry) => entry.animation).filter((name) => !known.includes(name))).toEqual(
      [],
    );
  });
});
