import { expect, test, type Page } from '@playwright/test';
import { makePdf, makePng, openTool, watchPage } from './support';

/*
 * The motion system, in a real browser: every project the repository defines
 * runs this file, so each behaviour is held in Chromium, in Safari's engine
 * on a desktop and on an iPhone, and in Firefox, with a pointer, a finger and
 * the keyboard.
 *
 * What is asserted is what the system promises (docs/SHELLS.md, "Motion"):
 * the state changes at once and the motion follows it, nothing moves on a
 * first load, leaving is quicker than arriving, and all of it is off for
 * anyone who asks, by the system setting or by the switch in Settings. How a
 * thing looks mid-flight is not asserted; the recordings in the design folder
 * are for that.
 */

const TOKENS = { instant: 0.08, quick: 0.12, short: 0.18, long: 0.26 };

const isPhone = () => /phone|iphone/.test(test.info().project.name);

/** Seconds, from a computed `animation-duration` or `transition-duration`. */
function seconds(value: string): number {
  const first = value.split(',')[0]?.trim() ?? '';
  return first.endsWith('ms') ? Number.parseFloat(first) / 1000 : Number.parseFloat(first);
}

/** Records every view transition the page starts, with its types. */
async function watchTransitions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record: { types: string[]; groups: string[] }[] = [];
    const pending: Promise<void>[] = [];
    Object.assign(window, { __transitions: record, __transitionsReady: pending });
    const original = document.startViewTransition?.bind(document);
    if (!original) return;
    type Start = typeof document.startViewTransition;
    document.startViewTransition = ((argument?: unknown) => {
      const transition = original(argument as never);
      const types = (argument as { types?: string[] } | undefined)?.types ?? [];
      const entry = { types: [...types], groups: [] as string[] };
      record.push(entry);
      pending.push(
        transition.ready.then(
          () => {
            for (const animation of document.getAnimations()) {
              const pseudo = (animation.effect as KeyframeEffect | null)?.pseudoElement ?? '';
              const name = /^::view-transition-group\((.+)\)$/.exec(pseudo)?.[1];
              if (name) entry.groups.push(name);
            }
          },
          () => undefined,
        ),
      );
      return transition;
    }) as Start;
  });
}

const transitions = (page: Page) =>
  page.evaluate(async () => {
    const state = window as unknown as {
      __transitions: { types: string[]; groups: string[] }[];
      __transitionsReady?: Promise<void>[];
    };
    await Promise.allSettled(state.__transitionsReady ?? []);
    return state.__transitions;
  });

const hasViewTransitions = (page: Page) =>
  page.evaluate(() => typeof document.startViewTransition === 'function');

/** The header's search control: a field on wide screens, an icon on narrow ones. */
function searchTrigger(page: Page) {
  return isPhone()
    ? page.locator('header button[aria-label="Search tools"]')
    : page.locator('header button[data-palette-trigger][aria-keyshortcuts]');
}

const palette = (page: Page) => page.getByRole('dialog', { name: 'Search tools' });

/** Follows a link the way a person does: intent first (hover, touch or focus), then the click. */
async function follow(page: Page, name: string | RegExp): Promise<void> {
  const link = page.locator('main').getByRole('link', { name }).first();
  await link.scrollIntoViewIfNeeded();
  if (isPhone()) await link.tap();
  else {
    await link.hover();
    await link.click();
  }
}

/**
 * The rules that scale an element while it is pressed, read from the page's
 * own stylesheets: the selectors with `:active` that would match it.
 */
function pressRules(element: Element): string[] {
  const found: string[] = [];
  const collect = (rule: CSSRule) => {
    if (rule instanceof CSSStyleRule && rule.selectorText.includes(':active')) {
      const pressed = rule.style.transform || rule.style.scale;
      if (pressed && element.matches(rule.selectorText.replace(/:active/g, ''))) {
        found.push(pressed);
      }
    }
    if ('cssRules' in rule) for (const inner of (rule as CSSGroupingRule).cssRules) collect(inner);
  };
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) collect(rule);
  return found;
}

test.describe('the page opens still', () => {
  test('nothing is animating once a page has loaded, and no transition was started', async ({
    page,
  }) => {
    await watchTransitions(page);
    for (const path of ['/', '/pdf/', '/settings/']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await transitions(page), path).toEqual([]);
      const running = await page.evaluate(() =>
        document
          .getAnimations()
          .filter((animation) => animation.playState === 'running')
          .map((animation) => (animation as CSSAnimation).animationName ?? 'transition'),
      );
      expect(running, path).toEqual([]);
    }
  });

  test('a favorite tool shows its star without the star arriving', async ({ page }) => {
    await openTool(page, 'code/base64');
    const favorite = page.getByRole('button', { name: 'Favorite', exact: true });
    await favorite.click();
    const pressed = page.getByRole('button', { name: 'Favorited' });
    await expect(pressed).toHaveAttribute('aria-pressed', 'true');
    // Pressed: the star arrives.
    await expect(pressed.locator('svg')).toHaveClass(/animate-star/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Favorited' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Favorited' }).locator('svg')).not.toHaveClass(
      /animate-star/,
    );
  });
});

test.describe('controls', () => {
  test('a button gives under the pointer or finger, in under 100 ms', async ({ page }) => {
    await openTool(page, 'code/uuid-generator');
    const button = page.getByRole('button', { name: /^Generate/ }).first();
    await expect(button).toBeVisible();
    const style = await button.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { property: computed.transitionProperty, duration: computed.transitionDuration };
    });
    expect(style.property).toContain('transform');
    expect(style.property).not.toMatch(/\b(all|width|height)\b/);
    // A control that becomes available (disabled ones are drawn at half
    // strength) is available at once, at full contrast: opacity does not fade.
    expect(style.property).not.toContain('opacity');
    expect(seconds(style.duration)).toBeCloseTo(TOKENS.instant, 3);
    expect(seconds(style.duration)).toBeLessThan(0.1);

    // The pressed state is in the stylesheet for it, and for an icon button.
    expect(await button.evaluate(pressRules)).toEqual(['scale(var(--motion-press))']);
    expect(
      await page.getByRole('button', { name: /^Copy/ }).first().evaluate(pressRules),
    ).toHaveLength(1);

    // Held down, it really is smaller. (A touch cannot be held from a test in
    // Safari's phone engine; the rule above is what a finger gets there.)
    if (test.info().project.name === 'webkit-iphone') return;
    const box = await button.boundingBox();
    if (!box) throw new Error('the button has no box');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect
      .poll(() =>
        button.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a),
      )
      .toBeCloseTo(0.97, 2);
    await page.mouse.up();
    await expect
      .poll(() =>
        button.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a),
      )
      .toBe(1);
  });

  test('a disabled button does not give', async ({ page }) => {
    await openTool(page, 'business/loan-calculator');
    const reset = page.getByRole('button', { name: 'Reset' }).first();
    await expect(reset).toBeDisabled();
    // The rule that scales a pressed control leaves a disabled one out.
    const pressed = await reset.evaluate(pressRules);
    expect(pressed).toEqual([]);
  });

  test('the segmented highlight belongs to the chosen option, by pointer and by keyboard', async ({
    page,
  }) => {
    await openTool(page, 'code/base64');
    const group = page.getByRole('group', { name: 'Direction' });
    const shown = () =>
      group.locator('label').evaluateAll((labels) =>
        labels
          .filter((label) => {
            const thumb = label.querySelector('[data-thumb]');
            return thumb !== null && getComputedStyle(thumb).display !== 'none';
          })
          .map((label) => label.textContent?.trim()),
      );
    expect(await shown()).toEqual(['Encode']);

    await group.getByText('Decode', { exact: true }).click();
    await expect(group.getByRole('radio', { name: 'Decode' })).toBeChecked();
    // The choice is made at once; the highlight is already the new option's.
    expect(await shown()).toEqual(['Decode']);

    await group.getByRole('radio', { name: 'Decode' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(group.getByRole('radio', { name: 'Encode' })).toBeChecked();
    expect(await shown()).toEqual(['Encode']);
    // The labels stay readable above the highlight while it travels.
    const order = await group
      .locator('label')
      .first()
      .evaluate((label) => {
        const thumb = label.querySelector('[data-thumb]');
        const text = label.querySelector('span:not([data-thumb])');
        return {
          thumb: thumb ? getComputedStyle(thumb).zIndex : '',
          text: text ? getComputedStyle(text).zIndex : '',
        };
      });
    expect(Number(order.text)).toBeGreaterThan(Number(order.thumb) || 0);
  });

  test('a switch moves its thumb with transform', async ({ page }) => {
    await page.goto('/settings/');
    const toggle = page.getByRole('switch', { name: 'Reduce motion' });
    const thumb = toggle.locator('xpath=following-sibling::span[1]');
    const style = await thumb.evaluate((element) => getComputedStyle(element).transitionProperty);
    expect(style).toContain('translate');
    expect(style).not.toMatch(/\b(all|left|margin)\b/);
    await toggle.check();
    await expect(toggle).toBeChecked();
    await expect
      .poll(() => thumb.evaluate((element) => getComputedStyle(element).translate))
      .toBe('16px');
  });
});

test.describe('the search palette', () => {
  /** The copies of the palette that are fading out: at most one, for a moment. */
  const fading = (page: Page) => page.locator('dialog[data-leaving]');

  /** Opens the palette and lets the code that fades it out arrive. */
  async function open(page: Page) {
    const trigger = searchTrigger(page);
    if (isPhone()) await trigger.tap();
    else await trigger.click();
    await expect(palette(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
  }

  test('grows from the control that opened it, and gives focus back the moment it closes', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // The first opening fetches the results and the palette's own motion; the
    // window is already opening by then. From the second on, all of it is there.
    await open(page);
    const dialog = palette(page);
    await expect(dialog.getByRole('combobox')).toBeFocused();
    await page.evaluate(() => {
      document
        .querySelector<HTMLButtonElement>(
          'dialog[data-scroll-lock] button[aria-label="Close search"]',
        )
        ?.click();
    });
    await expect(dialog).toBeHidden();
    await expect(fading(page)).toHaveCount(0);
    await open(page);
    await expect(dialog.getByRole('combobox')).toBeFocused();

    const opened = await dialog.evaluate((element) => {
      const computed = getComputedStyle(element);
      return {
        animation: computed.animationName,
        duration: computed.animationDuration,
        origin: (element as HTMLElement).style.transformOrigin,
        left: (element as HTMLElement).offsetLeft,
        top: (element as HTMLElement).offsetTop,
      };
    });
    expect(opened.animation).toBe('pop-in');
    expect(seconds(opened.duration)).toBeCloseTo(TOKENS.long, 3);
    // The origin is the middle of the trigger, measured from the palette's corner.
    const box = await searchTrigger(page).boundingBox();
    if (!box) throw new Error('the trigger has no box');
    const [x, y] = opened.origin.split(' ').map((part) => Number.parseFloat(part));
    expect(x).toBeCloseTo(box.x + box.width / 2 - opened.left, 0);
    expect(y).toBeCloseTo(box.y + box.height / 2 - opened.top, 0);

    await dialog.getByRole('combobox').fill('merge');
    await expect(dialog.getByRole('option').first()).toContainText('Merge PDF');

    // Close it and look in the same instant: the window is already shut and
    // focus already back, while a copy that cannot be reached fades where it was.
    const closing = await page.evaluate(() => {
      const element = document.querySelector<HTMLDialogElement>('dialog[data-scroll-lock]');
      element?.querySelector<HTMLButtonElement>('button[aria-label="Close search"]')?.click();
      const copy = document.querySelector<HTMLDialogElement>('dialog[data-leaving]');
      const timing = copy?.getAnimations()[0]?.effect?.getTiming();
      const frames = (
        copy?.getAnimations()[0]?.effect as KeyframeEffect | undefined
      )?.getKeyframes();
      return {
        open: element?.open,
        focus: document.activeElement?.hasAttribute('data-palette-trigger'),
        copy: copy !== null,
        inert: copy?.inert,
        hidden: copy?.getAttribute('aria-hidden'),
        pointer: copy ? getComputedStyle(copy).pointerEvents : '',
        typed: copy?.querySelector('input')?.value,
        ids: copy?.querySelectorAll('[id]').length,
        duration: timing?.duration,
        properties: [...new Set((frames ?? []).flatMap((frame) => Object.keys(frame)))]
          .filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key))
          .sort(),
      };
    });
    expect(closing).toEqual({
      open: false,
      focus: true,
      copy: true,
      inert: true,
      hidden: 'true',
      pointer: 'none',
      typed: 'merge',
      ids: 0,
      // Closing is quicker than opening.
      duration: TOKENS.quick * 1000,
      properties: ['opacity', 'transform'],
    });
    expect(TOKENS.quick).toBeLessThan(seconds(opened.duration));
    await expect(fading(page)).toHaveCount(0);
    // The real palette was emptied at once, whatever its copy showed.
    await expect(page.locator('dialog[data-scroll-lock] input')).toHaveValue('');
    watch.assertClean('the palette');
  });

  test('opened from the keyboard it grows from its own top edge, and Escape returns focus', async ({
    page,
  }) => {
    test.skip(isPhone(), 'a phone has no keyboard shortcut');
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: 'Favorites' }).first().focus();
    await page.keyboard.press('/');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((element) => (element as HTMLElement).style.transformOrigin)).toBe(
      '',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Favorites' }).first()).toBeFocused();
    await expect(dialog).toBeHidden();
    await expect(fading(page)).toHaveCount(0);
  });

  test('opened again while it is still fading, it is simply open', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await open(page);
    // Close and reopen without waiting for anything, three times over.
    for (let round = 0; round < 3; round += 1) {
      await page.evaluate(() => {
        document
          .querySelector<HTMLButtonElement>(
            'dialog[data-scroll-lock] button[aria-label="Close search"]',
          )
          ?.click();
      });
      await searchTrigger(page).click();
    }
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox')).toBeFocused();
    await dialog.getByRole('combobox').fill('merge');
    await expect(dialog.getByRole('option').first()).toContainText('Merge PDF');
    await expect(fading(page)).toHaveCount(0);
    expect(await page.locator('dialog').count()).toBe(1);
  });

  test('choosing a result changes the page without the palette fading over it', async ({
    page,
  }) => {
    await watchTransitions(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await open(page);
    const dialog = palette(page);
    await dialog.getByRole('combobox').fill('merge pdf');
    await expect(dialog.getByRole('option').first()).toContainText('Merge PDF');
    const copies = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let seen = 0;
          const observer = new MutationObserver((records) => {
            for (const record of records) {
              for (const node of record.addedNodes) {
                if (node instanceof HTMLElement && node.matches('[data-leaving]')) seen += 1;
              }
            }
          });
          observer.observe(document.body, { childList: true });
          setTimeout(() => {
            observer.disconnect();
            resolve(seen);
          }, 1200);
        }),
    );
    await dialog.getByRole('combobox').press('Enter');
    await expect(page).toHaveURL(/\/pdf\/merge-pdf\/$/);
    await expect(page.locator('h1')).toHaveText('Merge PDF');
    expect(await copies).toBe(0);
    if (await hasViewTransitions(page)) {
      expect((await transitions(page)).map((entry) => entry.types)).toEqual([['page-move']]);
    }
  });

  test('a file chosen in the palette closes it at once, with no copy fading under the launcher', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/about/');
    await page.waitForLoadState('networkidle');
    await open(page);
    const dialog = palette(page);
    const copies = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let seen = 0;
          const observer = new MutationObserver((records) => {
            for (const record of records) {
              for (const node of record.addedNodes) {
                if (node instanceof HTMLElement && node.matches('[data-leaving]')) seen += 1;
              }
            }
          });
          observer.observe(document.body, { childList: true });
          setTimeout(() => {
            observer.disconnect();
            resolve(seen);
          }, 1200);
        }),
    );
    // The palette's own picker holds the file as it closes: a copy of it once
    // stopped the closing altogether.
    await dialog
      .locator('input[type="file"]')
      .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 48) });
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('heading', { name: /What do you want to do with photo\.png/ }),
    ).toBeVisible();
    expect(await copies).toBe(0);
    watch.assertClean('choosing a file in the palette');
  });
});

test.describe('moving between pages', () => {
  test('a followed link cross-fades the page with the header held still', async ({ page }) => {
    const watch = watchPage(page);
    await watchTransitions(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(
      await page
        .locator('header')
        .first()
        .evaluate((element) => getComputedStyle(element).viewTransitionName),
    ).toBe((await hasViewTransitions(page)) ? 'site-header' : undefined);

    await follow(page, /^PDF & Documents/);
    await expect(page).toHaveURL(/\/pdf\/$/);
    await expect(page.locator('h1')).toHaveText('PDF & Documents');

    if (await hasViewTransitions(page)) {
      const [move, ...rest] = await transitions(page);
      expect(rest).toEqual([]);
      expect(move?.types).toEqual(['page-move']);
      // The header takes no part: it has no animated group of its own.
      expect(move?.groups).not.toContain('site-header');
      // Both pages list some of the same tools; their titles stay where they are.
      expect(move?.groups.filter((name) => name.startsWith('tool-title-'))).toEqual([]);
    } else {
      expect(await transitions(page)).toEqual([]);
    }
    // The page is usable at once: the fade does not swallow the next click.
    await follow(page, /^Merge PDF/);
    await expect(page).toHaveURL(/\/pdf\/merge-pdf\/$/);
    await expect(page.locator('h1')).toHaveText('Merge PDF');
    watch.assertClean('moving between pages');
  });

  test('a tool title is carried from its card to its page, and to nowhere else', async ({
    page,
  }) => {
    await watchTransitions(page);
    await page.goto('/pdf/');
    await page.waitForLoadState('networkidle');
    await follow(page, /^Merge PDF/);
    await expect(page.locator('h1')).toHaveText('Merge PDF');
    test.skip(!(await hasViewTransitions(page)), 'this browser has no view transitions');
    const [move] = await transitions(page);
    expect(move?.types).toEqual(['page-move', 'title-move']);
    const titles = (move?.groups ?? []).filter((name) => name.startsWith('tool-title-'));
    // From far down a long list (a phone), the top of the new page is out of
    // sight when the move starts and the title is not carried: the page is
    // cut and fades in. What never happens is some other title travelling.
    if (isPhone()) expect(['tool-title-pdf-merge-pdf']).toEqual(expect.arrayContaining(titles));
    else expect(titles).toEqual(['tool-title-pdf-merge-pdf']);
  });

  test('a scrolled page is cut rather than slid; an unscrolled one fades', async ({ page }) => {
    await watchTransitions(page);
    await page.goto('/pdf/');
    await page.waitForLoadState('networkidle');
    await follow(page, /^Add Page Numbers to PDF/);
    await expect(page.locator('h1')).toHaveText('Add Page Numbers to PDF');
    test.skip(!(await hasViewTransitions(page)), 'this browser has no view transitions');
    const first = await page.evaluate(() => document.documentElement.dataset.pageMove);
    // A phone has to scroll to reach even the first cards; a desktop does not.
    if (!isPhone()) expect(first).toBe('fade');

    await page.goto('/pdf/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await follow(page, /^Split PDF/);
    await expect(page.locator('h1')).toHaveText('Split PDF');
    expect(await page.evaluate(() => document.documentElement.dataset.pageMove)).toBe('cut');
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // No group moves the page: the stylesheet takes the animation off it.
    const [move] = await transitions(page);
    expect(move?.types).toContain('page-move');
  });

  test('a link followed from the keyboard is a page move too', async ({ page }) => {
    test.skip(isPhone(), 'keyboard');
    await watchTransitions(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page
      .locator('main')
      .getByRole('link', { name: /^PDF & Documents/ })
      .first()
      .focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pdf\/$/);
    if (await hasViewTransitions(page)) {
      expect((await transitions(page)).map((entry) => entry.types)).toEqual([['page-move']]);
    }
  });

  test('a tool redrawing itself never starts a transition', async ({ page }) => {
    await watchTransitions(page);
    await openTool(page, 'business/loan-calculator');
    await page.locator('input[inputmode="decimal"]').first().fill('31000');
    await openTool(page, 'code/base64');
    await page.getByRole('textbox').first().fill('hello');
    await page
      .getByRole('group', { name: 'Direction' })
      .getByText('Decode', { exact: true })
      .click();
    expect(await transitions(page)).toEqual([]);
  });

  test('on a narrow screen the category strip settles on the section you are in', async ({
    page,
  }) => {
    test.skip(!isPhone(), 'the strip only scrolls on a narrow screen');
    const inView = async () => {
      const chip = page.locator('nav[aria-label="Categories"] a[aria-current="page"]');
      const box = await chip.boundingBox();
      const width = page.viewportSize()?.width ?? 0;
      return box !== null && box.x >= 0 && box.x + box.width <= width;
    };
    // First load: it is simply there.
    await page.goto('/files/');
    await expect(page.locator('h1')).toBeVisible();
    await expect.poll(inView).toBe(true);
    // Moving to another section: the strip slides to it once the page has changed.
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await follow(page, /^Social & Marketing/);
    await expect(page).toHaveURL(/\/social\/$/);
    await expect.poll(inView).toBe(true);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });
});

test.describe('lists and progress', () => {
  async function addPdfs(page: Page, names: string[]) {
    const files = await Promise.all(
      names.map(async (name, index) => ({
        name,
        mimeType: 'application/pdf',
        buffer: await makePdf(index + 1),
      })),
    );
    await page.locator('[data-tool] input[type="file"]').setInputFiles(files);
  }

  /** A row's file name: the first thing in its text column, whole even where it is drawn cut. */
  const NAME = '.flex-1 > :first-child';
  const order = (page: Page) => page.locator(`[data-tool] li[data-row] ${NAME}`).allTextContents();

  test('rows arrive, change place and leave at once, with the motion following', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/merge-pdf');
    await addPdfs(page, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
    await expect(page.locator('li[data-row]')).toHaveCount(3);
    expect(
      await page
        .locator('li[data-row]')
        .first()
        .evaluate((row) => getComputedStyle(row).animationName),
    ).toBe('rise');

    // Record what the list does in the instant after each action.
    await page.evaluate((selector) => {
      const seen = { ghosts: 0, slides: [] as string[] };
      Object.assign(window, { __list: seen });
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node instanceof HTMLElement && node.matches('li[inert][aria-hidden="true"]')) {
              seen.ghosts += 1;
            }
          }
        }
      }).observe(document.body, { childList: true });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...rest: Parameters<typeof animate>) {
        if (this.matches('li[data-row]:not([inert])')) {
          const [from] = rest[0] as Keyframe[];
          const name = this.querySelector(selector)?.textContent;
          seen.slides.push(`${name} ${String(from?.transform)}`);
        }
        return animate.apply(this, rest);
      };
    }, NAME);
    const seen = () =>
      page.evaluate(
        () => (window as unknown as { __list: { ghosts: number; slides: string[] } }).__list,
      );

    // The code that slides rows is fetched once a list has rows; let it arrive.
    await page.waitForLoadState('networkidle');
    // Each step below starts from rest, so what it sets moving can be counted.
    const atRest = () =>
      expect
        .poll(() =>
          page.evaluate(
            () => document.getAnimations().filter((one) => one.playState === 'running').length,
          ),
        )
        .toBe(0);
    await atRest();

    // Reorder with the keyboard: the order is new in the same instant.
    await page.getByRole('button', { name: 'Move alpha.pdf down' }).focus();
    await page.keyboard.press('Enter');
    expect(await order(page)).toEqual(['bravo.pdf', 'alpha.pdf', 'charlie.pdf']);
    const swapped = (await seen()).slides;
    expect(swapped.map((slide) => slide.split(' ')[0]).sort()).toEqual(['alpha.pdf', 'bravo.pdf']);
    // Each came from where the other was: one up, one down, by transform alone.
    expect(swapped.join(' ')).toMatch(/alpha\.pdf translate\(0px, -\d+px\)/);
    expect(swapped.join(' ')).toMatch(/bravo\.pdf translate\(0px, \d+px\)/);

    // Remove one: it is gone from the list at once, the row below closes the
    // gap, and a copy that cannot be reached fades where it was.
    await atRest();
    const remove = page.getByRole('button', { name: 'Remove alpha.pdf' });
    if (isPhone()) await remove.tap();
    else await remove.click();
    expect(await order(page)).toEqual(['bravo.pdf', 'charlie.pdf']);
    const closed = await seen();
    expect(closed.ghosts).toBe(1);
    expect(closed.slides.slice(swapped.length).map((slide) => slide.split(' ')[0])).toEqual([
      'charlie.pdf',
    ]);
    await expect(page.locator('body > li')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove alpha.pdf' })).toHaveCount(0);

    // Quick, repeated reordering never leaves the list in a wrong order.
    for (let round = 0; round < 5; round += 1) {
      await page.getByRole('button', { name: 'Move bravo.pdf down' }).click();
      await page.getByRole('button', { name: 'Move bravo.pdf up' }).click();
    }
    expect(await order(page)).toEqual(['bravo.pdf', 'charlie.pdf']);
    await page.getByRole('button', { name: /^Merge/ }).click();
    await expect(page.getByRole('region', { name: /^Result/ })).toBeVisible({ timeout: 30_000 });
    watch.assertClean('the file list');
  });

  test('a finished file gets a check that draws itself once, beside words that say so', async ({
    page,
  }) => {
    await openTool(page, 'image/image-resizer');
    await page.locator('[data-tool] input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: makePng(64, 48),
    });
    await page.getByRole('button', { name: /^Resize/ }).click();
    const row = page.locator('li[data-row][data-status="done"]');
    await expect(row).toBeVisible({ timeout: 30_000 });
    const mark = row.locator('svg path[pathLength="1"]');
    await expect(mark).toHaveCount(1);
    const drawn = await mark.evaluate((path) => {
      const computed = getComputedStyle(path);
      return {
        animation: computed.animationName,
        count: computed.animationIterationCount,
        hidden: path.closest('svg')?.getAttribute('aria-hidden'),
      };
    });
    expect(drawn).toEqual({ animation: 'draw', count: '1', hidden: 'true' });
    // The same fact is in words: the result bar counts the finished file.
    await expect(page.getByText('1 file done', { exact: true })).toBeVisible();
    // The result bar's own tick is the same pattern: drawn once, in the stylesheet.
    const tick = page.locator('[data-result-bar] svg path[pathLength="1"]');
    await expect(tick).toHaveCount(1);
    expect(await tick.evaluate((path) => getComputedStyle(path).animationName)).toBe('draw');
  });

  test('the bar for work of unknown length has a still form when motion is off', async ({
    page,
  }) => {
    await page.goto('/about/');
    const read = () =>
      page.evaluate(() => {
        const track = document.createElement('div');
        track.style.width = '200px';
        const run = document.createElement('div');
        run.className = 'progress-run';
        track.append(run);
        document.body.append(track);
        const computed = getComputedStyle(run);
        const result = {
          animation: computed.animationName,
          width: run.getBoundingClientRect().width,
          hatched: computed.backgroundImage.includes('gradient'),
        };
        track.remove();
        return result;
      });
    expect(await read()).toEqual({ animation: 'progress', width: 80, hatched: false });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await read()).toEqual({ animation: 'none', width: 200, hatched: true });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      document.documentElement.dataset.motion = 'reduce';
    });
    expect(await read()).toEqual({ animation: 'none', width: 200, hatched: true });
  });
});

test.describe('the drop zone', () => {
  test('answers a file held over it, and lets go when the file leaves', async ({ page }) => {
    await openTool(page, 'pdf/merge-pdf');
    const zone = page
      .locator('[data-tool] .group')
      .filter({ has: page.locator('input[type="file"]') });
    const state = () =>
      zone.evaluate((element) => {
        const computed = getComputedStyle(element);
        const icon = element.querySelector('svg');
        return {
          dragging: element.hasAttribute('data-dragging'),
          border: computed.borderTopStyle,
          lift: icon ? getComputedStyle(icon).translate : '',
        };
      });
    expect(await state()).toEqual({ dragging: false, border: 'dashed', lift: 'none' });

    const drag = (type: string) =>
      zone.evaluate((element, name) => {
        const data = new DataTransfer();
        data.items.add(new File(['%PDF-1.4'], 'held.pdf', { type: 'application/pdf' }));
        element.dispatchEvent(
          new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer: data }),
        );
      }, type);

    await drag('dragenter');
    await expect.poll(async () => (await state()).dragging).toBe(true);
    expect((await state()).border).toBe('solid');
    await expect.poll(async () => (await state()).lift).toBe('0px -4px');
    // The words do not change: the zone still says what it takes.
    await expect(zone).toContainText(/drop/i);

    await drag('dragleave');
    await expect.poll(async () => (await state()).dragging).toBe(false);
    await expect.poll(async () => (await state()).lift).toBe('none');
  });
});

test.describe('a calculator', () => {
  test('shows the new figure at once and marks only what changed', async ({ page }) => {
    await openTool(page, 'business/loan-calculator');
    // The figures of the result: each is a button that copies it. (The form's
    // values are listed too, for paper only.)
    const stat = (label: string) =>
      page.locator('[data-tool] dl > div:has(dd button)').filter({ hasText: label }).first();
    const figure = (label: string) => stat(label).locator('dd').first().innerText();
    await expect(page.locator('[data-change-mark]')).toHaveCount(0);

    const before = await figure('Monthly payment');
    const term = await figure('Paid off in');
    const amount = page.locator('input[inputmode="decimal"]').first();
    await amount.fill('31000');
    // No counting up: the figure is the final one in the same instant.
    const after = await figure('Monthly payment');
    expect(after).not.toBe(before);
    expect(await figure('Paid off in')).toBe(term);

    await expect(stat('Monthly payment').locator('[data-change-mark]')).toHaveCount(1);
    await expect(stat('Paid off in').locator('[data-change-mark]')).toHaveCount(0);
    const mark = await stat('Monthly payment')
      .locator('[data-change-mark]')
      .evaluate((element) => {
        const computed = getComputedStyle(element);
        return {
          animation: computed.animationName,
          hidden: element.getAttribute('aria-hidden'),
          pointer: computed.pointerEvents,
        };
      });
    expect(mark).toEqual({ animation: 'highlight', hidden: 'true', pointer: 'none' });
    // At rest the mark is invisible, and the figure is still the same.
    await expect
      .poll(() =>
        stat('Monthly payment')
          .locator('[data-change-mark]')
          .evaluate((element) => getComputedStyle(element).opacity),
      )
      .toBe('0');
    expect(await figure('Monthly payment')).toBe(after);
  });
});

for (const how of ['the system setting', 'the switch in Settings'] as const) {
  test.describe(`with motion off by ${how}`, () => {
    test.beforeEach(async ({ page }) => {
      await watchTransitions(page);
      if (how === 'the system setting') {
        await page.emulateMedia({ reducedMotion: 'reduce' });
      } else {
        await page.goto('/settings/');
        await page.getByRole('switch', { name: 'Reduce motion' }).check();
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
      }
    });

    test('every animation and transition on the page is instant', async ({ page }) => {
      await openTool(page, 'code/base64');
      const slowest = await page.evaluate(() => {
        let longest = 0;
        const toSeconds = (value: string) =>
          Math.max(
            ...value.split(',').map((part) => {
              const text = part.trim();
              return text.endsWith('ms') ? Number.parseFloat(text) / 1000 : Number.parseFloat(text);
            }),
          );
        for (const element of document.querySelectorAll('*')) {
          for (const pseudo of [undefined, '::before', '::after']) {
            const computed = getComputedStyle(element, pseudo);
            longest = Math.max(
              longest,
              toSeconds(computed.animationDuration),
              toSeconds(computed.transitionDuration),
            );
          }
        }
        return longest;
      });
      expect(slowest).toBeLessThan(0.001);
    });

    test('the palette opens and closes at once, with nothing left fading', async ({ page }) => {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await searchTrigger(page).click();
      const dialog = palette(page);
      await expect(dialog).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(
        seconds(await dialog.evaluate((element) => getComputedStyle(element).animationDuration)),
      ).toBeLessThan(0.001);
      const left = await page.evaluate(async () => {
        document
          .querySelector<HTMLButtonElement>('dialog button[aria-label="Close search"]')
          ?.click();
        let copies = document.querySelectorAll('[data-leaving]').length;
        for (let frame = 0; frame < 6; frame += 1) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          copies += document.querySelectorAll('[data-leaving]').length;
        }
        return { copies, open: document.querySelectorAll('dialog[open]').length };
      });
      expect(left).toEqual({ copies: 0, open: 0 });
    });

    test('moving between pages starts no transition', async ({ page }) => {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await follow(page, /^PDF & Documents/);
      await expect(page).toHaveURL(/\/pdf\/$/);
      await follow(page, /^Merge PDF/);
      await expect(page.locator('h1')).toHaveText('Merge PDF');
      expect(await transitions(page)).toEqual([]);
    });

    test('a list changes with nothing sliding and nothing left behind', async ({ page }) => {
      await openTool(page, 'pdf/merge-pdf');
      await page.locator('[data-tool] input[type="file"]').setInputFiles([
        { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
        { name: 'bravo.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
      ]);
      await expect(page.locator('li[data-row]')).toHaveCount(2);
      await page.evaluate(() => {
        const seen = { animated: 0, ghosts: 0 };
        Object.assign(window, { __still: seen });
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (this: Element, ...rest: Parameters<typeof animate>) {
          seen.animated += 1;
          return animate.apply(this, rest);
        };
        new MutationObserver((records) => {
          for (const record of records) seen.ghosts += record.addedNodes.length;
        }).observe(document.body, { childList: true });
      });
      await page.getByRole('button', { name: 'Move alpha.pdf down' }).click();
      await page.getByRole('button', { name: 'Remove alpha.pdf' }).click();
      await expect(page.locator('li[data-row]')).toHaveCount(1);
      expect(
        await page.evaluate(
          () => (window as unknown as { __still: { animated: number; ghosts: number } }).__still,
        ),
      ).toEqual({ animated: 0, ghosts: 0 });
    });

    test('a toast is removed without a fade', async ({ page }) => {
      await openTool(page, 'code/uuid-generator');
      await page.getByRole('button', { name: /^Copy/ }).first().click();
      const toasts = page.locator('[role="status"][aria-live="polite"] > div');
      await expect(toasts.first()).toBeVisible();
      await expect(toasts).toHaveCount(0, { timeout: 8000 });
      // While it was leaving, its sink took no time at all.
      expect(await page.locator('[role="status"] .animate-sink').count()).toBe(0);
    });
  });
}

test.describe('cost', () => {
  /*
   * The larger surfaces, measured on a processor slowed four times, which is
   * roughly a mid-range phone. Everything that moves is transform and opacity,
   * so the animation itself runs off the main thread; what this holds is that
   * the main thread stays free while it does: no long task, and frames kept.
   * The action that starts each one (rendering the palette, loading a page) is
   * the job, not the motion, so measuring begins once the motion has.
   */
  test.describe.configure({ retries: 2 });

  type Frames = { long: number[]; gaps: number[] };

  async function measure(page: Page, during: () => Promise<void>, ms: number): Promise<Frames> {
    await page.evaluate(() => {
      const record = { long: [] as number[], gaps: [] as number[], on: true };
      Object.assign(window, { __cost: record });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (record.on) record.long.push(entry.duration);
      }).observe({ type: 'longtask' });
      let last = 0;
      const tick = (now: number) => {
        if (!record.on) return;
        if (last > 0) record.gaps.push(now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await during();
    await page.waitForTimeout(ms);
    return page.evaluate(() => {
      const record = (window as unknown as { __cost: Frames & { on: boolean } }).__cost;
      record.on = false;
      return { long: record.long, gaps: record.gaps };
    });
  }

  function expectSmooth(frames: Frames, what: string) {
    test.info().annotations.push({
      type: 'motion-cost',
      description: `${what}: ${frames.gaps.length} frames, worst ${Math.max(0, ...frames.gaps).toFixed(1)} ms, long tasks ${JSON.stringify(frames.long.map(Math.round))}`,
    });
    expect(frames.gaps.length, `${what}: frames were produced`).toBeGreaterThan(5);
    expect(frames.long, `${what}: long tasks while it moved`).toEqual([]);
    // 60 a second is 16.7 ms a frame. Two missed in a row is a visible stall.
    const dropped = frames.gaps.filter((gap) => gap > 50);
    expect(dropped, `${what}: stalls of three frames or more`).toEqual([]);
  }

  test('the palette, the page move and a changing list keep their frames at a quarter speed', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium' || test.info().project.name !== 'desktop-light',
      'processor throttling and long-task timing are Chromium tools; one project is enough',
    );
    test.slow();
    const session = await page.context().newCDPSession(page);

    // The palette: load its code and the search index first, then measure a
    // second opening and its closing.
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await searchTrigger(page).click();
    await expect(palette(page).getByRole('option').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(page.locator('dialog[data-leaving]')).toHaveCount(0);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await searchTrigger(page).click();
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Escape');
    // Closing tears down the modal dialog and unmounts the results in its first
    // task; the motion is the fading copy that follows (matching opening below).
    const closing = await measure(page, async () => undefined, 300);
    await expect(palette(page)).toBeHidden();
    expectSmooth({ long: closing.long, gaps: closing.gaps.slice(2) }, 'the palette closing');
    await searchTrigger(page).evaluate((element) => (element as HTMLElement).click());
    const opening = await measure(page, async () => undefined, 400);
    await expect(palette(page)).toBeVisible();
    // Opening renders the list in its first frame; the motion is what follows.
    expectSmooth({ long: opening.long, gaps: opening.gaps.slice(2) }, 'the palette opening');
    await page.keyboard.press('Escape');

    // A list changing: three rows, one moved, one removed.
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await openTool(page, 'pdf/merge-pdf');
    await page.locator('[data-tool] input[type="file"]').setInputFiles([
      { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
      { name: 'bravo.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
      { name: 'charlie.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
    ]);
    await expect(page.locator('li[data-row]')).toHaveCount(3);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Reordering and removing commit the updated list in their first task; the
    // motion is the FLIP slide and fading copy that follow (matching above).
    await page
      .getByRole('button', { name: 'Move alpha.pdf down' })
      .evaluate((element) => (element as HTMLElement).click());
    const reorder = await measure(page, async () => undefined, 350);
    expectSmooth({ long: reorder.long, gaps: reorder.gaps.slice(2) }, 'a row changing place');
    await page
      .getByRole('button', { name: 'Remove alpha.pdf' })
      .evaluate((element) => (element as HTMLElement).click());
    const removal = await measure(page, async () => undefined, 350);
    await expect(page.locator('li[data-row]')).toHaveCount(2);
    expectSmooth({ long: removal.long, gaps: removal.gaps.slice(2) }, 'a row leaving');

    // The page move: measured from the moment the transition is ready, which
    // is after the new page has rendered. It is a move to a page of links: on
    // a tool's page the tool's own code arrives and starts up under the fade,
    // which is the job and not the motion (the fade itself is drawn off the
    // main thread and does not wait for it).
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const link = page
      .locator('main')
      .getByRole('link', { name: /^PDF & Documents/ })
      .first();
    await link.hover();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      const record = { long: [] as number[], gaps: [] as number[], on: false, readyAt: Infinity };
      Object.assign(window, { __move: record });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (record.on && entry.startTime >= record.readyAt) record.long.push(entry.duration);
        }
      }).observe({ type: 'longtask' });
      const original = document.startViewTransition.bind(document);
      type Start = typeof document.startViewTransition;
      document.startViewTransition = ((argument?: unknown) => {
        const transition = original(argument as never);
        void transition.ready.then(() => {
          record.readyAt = performance.now();
          record.on = true;
          let last = 0;
          const tick = (now: number) => {
            if (!record.on) return;
            if (last > 0) record.gaps.push(now - last);
            last = now;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        void transition.finished.then(() => {
          record.on = false;
        });
        return transition;
      }) as Start;
    });
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await link.click();
    await expect(page.locator('h1')).toHaveText('PDF & Documents');
    await page.waitForTimeout(600);
    const move = await page.evaluate(() => (window as unknown as { __move: Frames }).__move);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    expectSmooth(move, 'the page move');
  });
});
