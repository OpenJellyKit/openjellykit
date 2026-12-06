import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  makePdf,
  makePng,
  openTool,
  readDownload,
  savedFile,
  watchPage,
} from './support';

/*
 * The result bar in the other four shells and in the custom layouts, in every
 * browser project: what each kind of result can do (text, figures and tables,
 * a picture on a canvas, an inspection report), what Save, Copy, Share and
 * Print hand to the browser, the keys that run a tool and save its result,
 * and the size of every control under a finger.
 *
 * The share sheet and the clipboard belong to the operating system, so both
 * are stood in for where a test needs to see what they are handed. Nothing in
 * any of these journeys may reach the network.
 */

type SharedCall = {
  keys: string[];
  files: { name: string; type: string; size: number; isFile: boolean }[];
  text: string | null;
  url: string | null;
};

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

/** Gives the page a share sheet that takes any file, and records what it is handed. */
async function standInForShareSheet(page: Page) {
  await page.addInitScript(() => {
    const shared: unknown[] = [];
    (window as unknown as { sharedCalls: unknown[] }).sharedCalls = shared;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        shared.push({
          keys: Object.keys(data),
          files: (data.files ?? []).map((file) => ({
            name: file.name,
            type: file.type,
            size: file.size,
            isFile: file instanceof File,
          })),
          text: data.text ?? null,
          url: data.url ?? null,
        });
      },
    });
  });
}

/** A clipboard that records the text it is given, the same in every browser. */
async function standInForClipboard(page: Page) {
  await page.addInitScript(() => {
    const copied: string[] = [];
    (window as unknown as { copiedTexts: string[] }).copiedTexts = copied;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
  });
}

/** Makes the page believe it is on an iPhone, whichever browser runs the test. */
async function pretendIphone(page: Page) {
  await page.addInitScript((userAgent) => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => userAgent });
    // An iPhone has a touch screen; a desktop browser that only borrows its name has none.
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 });
  }, IPHONE);
}

const sharedCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { sharedCalls: SharedCall[] }).sharedCalls);
const copiedTexts = (page: Page) =>
  page.evaluate(() => (window as unknown as { copiedTexts: string[] }).copiedTexts);
const timesPrinted = (page: Page) =>
  page.evaluate(() => (window as unknown as { printed: number }).printed);

/**
 * Every request the page makes from here on, but for one kind: a GET for a
 * piece of the site's own code, which is how the result bar itself arrives.
 * Nothing a person typed, chose or made may be in any request at all.
 */
function watchNetwork(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/.test(url)) return;
    const { origin, pathname, search } = new URL(url);
    const ownCode =
      request.method() === 'GET' &&
      origin === new URL(page.url()).origin &&
      /^\/_next\/static\/[\w./-]+\.(?:js|css)$/.test(pathname) &&
      search === '';
    if (!ownCode) requests.push(`${request.method()} ${url}`);
  });
  return requests;
}

/** A tap where the project has a touch screen, a click where it has a mouse. */
async function press(locator: Locator, hasTouch: boolean) {
  await (hasTouch ? locator.tap() : locator.click());
}

/** The filled buttons on screen: there should only ever be one. */
const primaryButtons = (page: Page) =>
  page.getByRole('main').locator('button[class*="bg-accent "]:visible');

const toolArea = (page: Page) => page.locator('[data-tool]');

/** The first sign of a person, which is what brings the bar to a result that was there on arrival. */
async function arrive(page: Page) {
  await page.keyboard.press('Shift');
}

/**
 * Everything in the tool that a finger can press, with its size. A switch, a
 * radio button and a file picker are pressed through their label, so the
 * label is what is measured.
 */
async function touchTargets(page: Page) {
  return toolArea(page).evaluate((tool) => {
    const found: { what: string; width: number; height: number }[] = [];
    const selector =
      'button, a[href], select, textarea, summary, input:not([type="hidden"]), [role="button"]';
    for (const element of tool.querySelectorAll<HTMLElement>(selector)) {
      let target: HTMLElement = element;
      if (element instanceof HTMLInputElement) {
        const viaLabel =
          ['checkbox', 'radio', 'file'].includes(element.type) ||
          element.classList.contains('sr-only');
        if (viaLabel) target = element.closest('label') ?? element;
      }
      const box = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
      // A link inside a sentence is sized by its line of text, as the guideline allows.
      if (target.tagName === 'A' && style.display === 'inline') continue;
      const what =
        target.getAttribute('aria-label') ||
        target.textContent?.trim().slice(0, 40) ||
        target.getAttribute('type') ||
        target.tagName;
      found.push({
        what: `${target.tagName.toLowerCase()} "${what}"`,
        width: box.width,
        height: box.height,
      });
    }
    return found;
  });
}

async function expectAllTouchSized(page: Page, context: string) {
  const small = (await touchTargets(page)).filter(
    (target) => target.height < 43.5 || target.width < 43.5,
  );
  expect(small, `${context}: controls under 44 px`).toEqual([]);
}

test.describe('generator shell', () => {
  test('the value has Save, Copy and Share under it, one filled button, and no trip to the network', async ({
    page,
    hasTouch,
    isMobile,
  }) => {
    const watch = watchPage(page);
    await standInForShareSheet(page);
    await standInForClipboard(page);
    await openTool(page, 'security/password-generator');
    await expect(page.getByLabel('Generated password')).not.toHaveText('');
    await arrive(page);
    const requests = watchNetwork(page);

    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar).toBeVisible();
    // What was made, in the tool's own words.
    await expect(bar.getByRole('heading')).toHaveText(
      /^20-character password, \d+ bits of entropy$/,
    );
    await expect(primaryButtons(page)).toHaveCount(1);
    await expect(primaryButtons(page)).toHaveText('Save');
    // The old header buttons are gone: the bar is the one place.
    await expect(
      page.getByRole('region', { name: 'Your password' }).getByRole('button'),
    ).toHaveCount(0);

    const password = (await page.getByLabel('Generated password').textContent()) ?? '';
    expect(password).toHaveLength(20);

    const save = bar.getByRole('button', { name: /^Save passwords\.txt, 20 B$/ });
    const [saved] = await Promise.all([page.waitForEvent('download'), press(save, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('passwords.txt');
    expect((await readDownload(saved)).toString()).toBe(password);

    const copy = bar.getByRole('button', { name: 'Copy', exact: true });
    await expect(copy).toHaveText('Copy');
    await press(copy, hasTouch);
    await expect.poll(() => copiedTexts(page)).toEqual([password]);

    await press(bar.getByRole('button', { name: 'Share this text' }), hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['text']);
    expect(call?.text).toBe(password);

    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    // A password never goes into the address.
    expect(page.url()).not.toContain(encodeURIComponent(password));
    if (isMobile) await expectAllTouchSized(page, 'password generator');
    await expectAccessible(page, 'generator result bar');
    await expectNoSidewaysScroll(page, 'generator result bar');
    watch.assertClean('generator result bar');
  });

  test('several values: every one copies with a word, and the bar copies them all', async ({
    page,
    hasTouch,
  }) => {
    await standInForClipboard(page);
    await openTool(page, 'code/uuid-generator');
    await page.getByRole('textbox', { name: 'How many' }).fill('3');
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar.getByRole('heading')).toHaveText('Generated 3 UUIDs');

    const second = page.getByRole('button', { name: 'Copy UUID 2' });
    await expect(second).toHaveText('Copy');
    await press(second, hasTouch);
    await press(bar.getByRole('button', { name: 'Copy all' }), hasTouch);
    const copied = await copiedTexts(page);
    expect(copied).toHaveLength(2);
    expect(copied[1]?.split('\n')).toHaveLength(3);
    expect(copied[1]?.split('\n')[1]).toBe(copied[0]);
  });

  test('Ctrl or Command with Enter makes a new value, from anywhere in the tool', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no Ctrl key');
    await openTool(page, 'security/password-generator');
    const value = page.getByLabel('Generated password');
    await expect(value).not.toHaveText('');
    const first = await value.textContent();
    await page.getByRole('slider', { name: 'Length' }).focus();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(value).not.toHaveText(first ?? '');

    // In the site's own search field the keys are not the tool's to take.
    const second = await value.textContent();
    await page.getByRole('main').press('/');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.keyboard.press('Escape');
    await expect(value).toHaveText(second ?? '');
  });
});

test.describe('calculator shell', () => {
  async function openLoan(page: Page) {
    await openTool(page, 'business/loan-calculator');
    await arrive(page);
    const bar = page.getByRole('group', { name: 'Copy, share or print' });
    await expect(bar).toBeVisible();
    return bar;
  }

  test('the figures have Copy summary, Share and Print under them', async ({
    page,
    hasTouch,
    isMobile,
  }) => {
    const watch = watchPage(page);
    await standInForShareSheet(page);
    await standInForClipboard(page);
    const bar = await openLoan(page);
    const requests = watchNetwork(page);

    await expect(bar.getByRole('heading')).toHaveText('Monthly payment: 1,535.22');
    await expect(primaryButtons(page)).toHaveCount(1);
    await expect(primaryButtons(page)).toHaveText('Copy summary');

    await page.getByRole('textbox', { name: 'Loan amount' }).fill('100000');
    await expect(bar.getByRole('heading')).toHaveText('Monthly payment: 614.09');
    // The address catches up with the form a moment after the last key.
    await expect(page).toHaveURL(/#amount=100000/);

    await press(bar.getByRole('button', { name: 'Copy summary' }), hasTouch);
    await expect.poll(() => copiedTexts(page)).toHaveLength(1);
    const [summary] = await copiedTexts(page);
    const blocks = summary?.split('\n\n') ?? [];
    expect(blocks[0]).toBe('Loan Calculator');
    expect(blocks[1]).toContain('Inputs\nLoan amount: 100000\n');
    expect(blocks[1]).toContain('Term: 25 years');
    expect(summary).toContain('Monthly payment: 614.09');
    // The year-by-year table has its own copy: the summary stays short.
    expect(summary).not.toContain('Balance at year end');
    // Last, the link that reopens this calculation: the form's values and nothing else.
    expect(blocks.at(-1)).toBe(page.url());
    expect(page.url()).toMatch(/\/business\/loan-calculator\/#amount=100000$/);

    await press(bar.getByRole('button', { name: 'Share this text' }), hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['text']);
    expect(call?.text).toBe(summary);

    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    if (isMobile) await expectAllTouchSized(page, 'loan calculator');
    await expectAccessible(page, 'calculator result bar');
    await expectNoSidewaysScroll(page, 'calculator result bar');
    watch.assertClean('calculator result bar');
  });

  test('a figure copies itself, and a table copies as cells and saves as CSV', async ({
    page,
    hasTouch,
  }) => {
    await standInForClipboard(page);
    await openLoan(page);
    const requests = watchNetwork(page);

    const figure = page.getByRole('button', { name: 'Copy Monthly payment, 1,535.22' });
    await expect(figure).toHaveText('1,535.22');
    await press(figure, hasTouch);
    await expect(page.getByText('Copied 1,535.22')).toBeVisible();

    const copyTable = page.getByRole('button', { name: 'Copy table: Year by year' });
    await expect(copyTable).toHaveText('Copy table');
    await press(copyTable, hasTouch);
    await expect.poll(() => copiedTexts(page)).toHaveLength(2);
    const [first, table] = await copiedTexts(page);
    expect(first).toBe('1,535.22');
    const lines = table?.split('\n') ?? [];
    // A heading row and one row for each of the 25 years.
    expect(lines).toHaveLength(26);
    expect(lines[0]).toBe('Year\tPrincipal paid\tInterest paid\tBalance at year end');
    expect(lines[1]).toBe('1\t4,792.23\t13,630.39\t245,207.77');

    const saveCsv = page.getByRole('button', { name: 'Save CSV: Year by year' });
    await expect(saveCsv).toHaveText('Save CSV');
    const csv = await savedFile(page, () => press(saveCsv, hasTouch));
    expect(csv.name).toBe('year-by-year.csv');
    // A byte-order mark first, so a spreadsheet reads the file as UTF-8.
    expect([...csv.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const rows = csv.bytes.subarray(3).toString('utf8').split('\r\n');
    expect(rows).toHaveLength(27);
    expect(rows[1]).toBe('1,"4,792.23","13,630.39","245,207.77"');
    expect(rows[26]).toBe('');

    await page.waitForTimeout(300);
    // Made on the device: the clipboard and a download, and no request.
    expect(requests).toEqual([]);
  });

  test('Print prints the inputs and the result, and not the page around them', async ({
    page,
    hasTouch,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed += 1;
      };
    });
    const bar = await openLoan(page);
    const requests = watchNetwork(page);
    await press(bar.getByRole('button', { name: 'Print', exact: true }), hasTouch);
    expect(await timesPrinted(page)).toBe(1);

    const inputs = page.locator('[data-print-inputs]');
    const lastLine = page.locator('[data-print-footer]');
    const table = page.getByRole('region', { name: 'Year by year' });
    // On screen the printed extras are not shown, and the table is a scroll box.
    await expect(inputs).toBeHidden();
    await expect(lastLine).toBeHidden();
    expect(await table.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);

    await page.emulateMedia({ media: 'print' });
    // The page furniture is gone.
    await expect(page.locator('body > header')).toBeHidden();
    await expect(page.locator('body > footer')).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'About Loan Calculator' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Related tools' })).toBeHidden();
    await expect(page.getByRole('button', { name: /Favorite/ })).toBeHidden();
    // So are the form and every button; the bar is all buttons.
    await expect(page.getByRole('textbox', { name: 'Loan amount' })).toBeHidden();
    await expect(bar).toBeHidden();
    await expect(page.getByRole('button', { name: 'Copy table: Year by year' })).toBeHidden();
    await expect(toolArea(page).locator('button:visible:not([aria-label^="Copy "])')).toHaveCount(
      0,
    );

    // What is printed: the title, the inputs as a list, the figures, the whole table, the last line.
    await expect(page.getByRole('heading', { level: 1, name: 'Loan Calculator' })).toBeVisible();
    await expect(inputs).toBeVisible();
    await expect(inputs).toContainText('Loan amount');
    await expect(inputs).toContainText('250000');
    await expect(inputs).toContainText('25 years');
    await expect(page.getByText('1,535.22').first()).toBeVisible();
    expect(await table.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeLessThanOrEqual(
      1,
    );
    await expect(table.getByRole('row')).toHaveCount(26);
    await expect(lastLine).toBeVisible();
    await expect(lastLine).toContainText('Worked out with Loan Calculator on ');
    await expect(lastLine).toContainText('/business/loan-calculator/');
    // Paper is white whatever the theme: ink is dark on it.
    const ink = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(ink).toBe('light');

    await page.emulateMedia({ media: 'screen' });
    await expect(bar).toBeVisible();
    expect(requests).toEqual([]);
  });
});

test.describe('inspector shell', () => {
  test('the readout can be saved, copied and shared as a report', async ({
    page,
    hasTouch,
    isMobile,
  }) => {
    const watch = watchPage(page);
    await standInForShareSheet(page);
    await standInForClipboard(page);
    await openTool(page, 'text/word-counter');
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    // Nothing to report yet: no bar, and no empty box waiting for one.
    await expect(bar).toHaveCount(0);

    const requests = watchNetwork(page);
    await page.getByRole('textbox', { name: 'Text' }).fill('One two three. Four five.');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('heading')).toHaveText('Words: 5');
    await expect(primaryButtons(page)).toHaveCount(1);

    const save = bar.getByRole('button', { name: /^Save word-counter-report\.txt, / });
    await expect(save).toHaveText('Save');
    const [saved] = await Promise.all([page.waitForEvent('download'), press(save, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('word-counter-report.txt');
    const report = (await readDownload(saved)).toString();
    expect(report).toContain('Words: 5');
    expect(report).toContain('Sentences: 2');

    const copy = bar.getByRole('button', { name: 'Copy report' });
    await expect(copy).toHaveText('Copy');
    await press(copy, hasTouch);
    await expect.poll(() => copiedTexts(page)).toEqual([report]);

    await press(bar.getByRole('button', { name: 'Share this text' }), hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    expect((await sharedCalls(page))[0]?.text).toBe(report);

    // A figure in the readout copies itself here too.
    await press(page.getByRole('button', { name: 'Copy Words, 5' }), hasTouch);
    await expect.poll(() => copiedTexts(page)).toEqual([report, '5']);

    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    expect(page.url()).not.toContain('three');
    if (isMobile) await expectAllTouchSized(page, 'word counter');
    await expectAccessible(page, 'inspector result bar');
    await expectNoSidewaysScroll(page, 'inspector result bar');
    watch.assertClean('inspector result bar');
  });

  test('input actions carry their word where the screen is wide, and only there', async ({
    page,
  }) => {
    await openTool(page, 'text/word-counter');
    const paste = page.getByRole('button', { name: 'Paste from clipboard' });
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    const word = paste.getByText('Paste', { exact: true });
    if (wide) await expect(word).toBeVisible();
    else await expect(word).toBeHidden();
    await expect(page.getByRole('button', { name: 'Clear input' })).toBeVisible();

    // The same for Reset, over a calculator's form and a picture's controls.
    for (const route of ['business/loan-calculator', 'social/qr-code-generator']) {
      await openTool(page, route);
      const reset = page.getByRole('button', { name: 'Reset to defaults' });
      const resetWord = reset.getByText('Reset', { exact: true });
      if (wide) await expect(resetWord).toBeVisible();
      else await expect(resetWord).toBeHidden();
    }
  });
});

test.describe('visual shell', () => {
  async function openQr(page: Page) {
    await openTool(page, 'social/qr-code-generator');
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    await arrive(page);
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar).toBeVisible();
    return bar;
  }

  test('the picture has Save, the other formats under its caret, and Copy where the browser can', async ({
    page,
    hasTouch,
    isMobile,
    browserName,
  }) => {
    const watch = watchPage(page);
    const bar = await openQr(page);
    const requests = watchNetwork(page);

    await expect(primaryButtons(page)).toHaveCount(2); // Save and its caret are one split button
    const save = bar.getByRole('button', { name: /^Save qr-code\.png/ });
    await expect(save).toHaveText('Save');
    const png = await savedFile(page, () => press(save, hasTouch));
    expect(png.name).toBe('qr-code.png');
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');

    // The old row of download buttons is gone; what it offered is under the caret.
    await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(0);
    await press(bar.getByRole('button', { name: 'More ways to save' }), hasTouch);
    const svgItem = page.getByRole('menuitem', { name: 'Download SVG' });
    await expect(svgItem).toBeVisible();
    const svg = await savedFile(page, () => press(svgItem, hasTouch));
    expect(svg.name).toBe('qr-code.svg');
    expect(svg.bytes.toString()).toMatch(/^<svg /);

    // Copy is offered exactly where the browser can put a picture on the clipboard.
    const canCopy = await page.evaluate(
      () => typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function',
    );
    await expect(bar.getByRole('button', { name: 'Copy image' })).toHaveCount(canCopy ? 1 : 0);
    // Without a share sheet there is no Share, and nothing stands in for it.
    const canShare = await page.evaluate(() => typeof navigator.share === 'function');
    if (!canShare) await expect(bar.getByRole('button', { name: /^Share/ })).toHaveCount(0);

    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    if (isMobile) await expectAllTouchSized(page, 'QR code generator');
    await expectAccessible(page, 'visual result bar');
    await expectNoSidewaysScroll(page, 'visual result bar');
    // Firefox logs a note of its own when a canvas is read back; it is not the page's.
    if (browserName !== 'firefox') watch.assertClean('visual result bar');
  });

  test('Share hands over the picture itself, made before the tap, under the name it shows', async ({
    page,
    hasTouch,
  }) => {
    await standInForShareSheet(page);
    const bar = await openQr(page);
    const requests = watchNetwork(page);
    const share = bar.getByRole('button', { name: 'Share qr-code.png' });
    // Enabled only once the file exists: the tap then opens the sheet at once.
    await expect(share).toBeEnabled();
    await press(share, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['files']);
    expect(call?.files).toHaveLength(1);
    expect(call?.files[0]?.name).toBe('qr-code.png');
    expect(call?.files[0]?.type).toBe('image/png');
    expect(call?.files[0]?.isFile).toBe(true);
    expect(call?.files[0]?.size).toBeGreaterThan(100);
    expect(call?.url).toBeNull();

    // A change to the picture is a new file: Share waits for it, then hands over the new one.
    await page
      .getByRole('textbox', { name: 'Content' })
      .fill('https://example.test/a-much-longer-address');
    await expect(share).toBeEnabled();
    await press(share, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(2);
    expect((await sharedCalls(page))[1]?.files[0]?.size).not.toBe(call?.files[0]?.size);

    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
  });

  test('on an iPhone the one button is Save or share, and it opens the share sheet inside the tap', async ({
    page,
    hasTouch,
  }) => {
    await standInForShareSheet(page);
    await pretendIphone(page);
    const bar = await openQr(page);
    const main = bar.getByRole('button', { name: 'Save or share qr-code.png' });
    await expect(main).toHaveText('Save or share');
    await expect(bar.getByRole('button', { name: /^Share / })).toHaveCount(0);
    await expect(bar).toContainText('Save or share opens your device’s own share sheet');
    await expect(main).toBeEnabled();

    let downloads = 0;
    page.on('download', () => (downloads += 1));
    await press(main, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['files']);
    expect(call?.files[0]?.name).toBe('qr-code.png');
    expect(call?.files[0]?.isFile).toBe(true);
    expect(downloads).toBe(0);

    // A plain download is one step away for anyone who wants it.
    await press(bar.getByRole('button', { name: 'More ways to save' }), hasTouch);
    const plain = page.getByRole('menuitem', { name: 'Download instead' });
    const png = await savedFile(page, () => press(plain, hasTouch));
    expect(png.name).toBe('qr-code.png');
  });

  test('a picture made from a file never puts the file’s name or contents in the address', async ({
    page,
  }) => {
    await openTool(page, 'social/social-image-resizer');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'family-holiday-private.png',
      mimeType: 'image/png',
      buffer: makePng(320, 200),
    });
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar).toBeVisible();
    await expect(page.getByText('family-holiday-private.png')).toBeVisible();
    // Give the address time to follow the controls, then look at all of it.
    await page.waitForTimeout(600);
    const address = page.url();
    expect(address).not.toContain('family');
    expect(address).not.toContain('holiday');
    expect(address).not.toMatch(/data:|blob:|base64/i);
    expect(address.length).toBeLessThan(300);
  });

  test('a thing CSS draws: the code is the result, with Save, Copy and its own pane', async ({
    page,
    hasTouch,
  }) => {
    await standInForClipboard(page);
    await openTool(page, 'design/css-gradient-generator');
    await arrive(page);
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('heading')).toHaveText('CSS ready');
    await press(bar.getByRole('button', { name: 'Copy CSS' }), hasTouch);
    await expect.poll(() => copiedTexts(page)).toHaveLength(1);
    expect((await copiedTexts(page))[0]).toMatch(/gradient\(/);
    const css = await savedFile(page, () =>
      press(bar.getByRole('button', { name: /^Save .+\.css/ }), hasTouch),
    );
    expect(css.bytes.toString()).toBe((await copiedTexts(page))[0]);
    // The snippet keeps its own buttons, each with its word.
    const pane = page.getByRole('region', { name: 'CSS', exact: true });
    await expect(pane.getByRole('button', { name: 'Copy CSS' })).toHaveText('Copy');
  });
});

test.describe('file shell', () => {
  async function mergeTwoPdfs(page: Page) {
    await openTool(page, 'pdf/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 500) },
    ]);
    // The page counts arrive a moment after the files.
    await expect(page.getByText('2 pages')).toBeVisible();
    await expect(page.getByText('1 page', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Merge PDFs' }).click();
    const bar = page.getByRole('region', { name: 'Result' });
    await expect(bar).toHaveAttribute('data-status', 'done');
    await expect(bar.getByRole('button', { name: /^Save / }).first()).toBeVisible();
    return bar;
  }

  test('a tool words its own headline: what was merged, and how many pages came of it', async ({
    page,
  }) => {
    const bar = await mergeTwoPdfs(page);
    await expect(bar.getByRole('heading')).toHaveText('Merged 2 files into one PDF · 3 pages');
    // No tools to go on to yet: the bar has no row for them, and no gap where it would be.
    await expect(bar.getByText('Next', { exact: true })).toHaveCount(0);
    await expect(bar.getByRole('link')).toHaveCount(0);
    const last = bar.locator(':scope > *').last();
    await expect(last.getByRole('button').first()).toBeVisible();
  });

  test('other tools say what they made too', async ({ page }) => {
    await openTool(page, 'pdf/split-pdf');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) });
    await page.getByRole('button', { name: 'Split PDF' }).click();
    const split = page.getByRole('region', { name: 'Result' });
    await expect(split.getByRole('heading')).toContainText(/^Split into \d+ PDFs?/);

    await openTool(page, 'image/image-compressor');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 64) });
    // A format every browser can write.
    await page.getByLabel('Save as').selectOption('jpeg');
    await page.getByRole('button', { name: 'Compress images' }).click();
    const compressed = page.getByRole('region', { name: 'Result' });
    // The tool's words, then the shell's account of the sizes.
    await expect(compressed.getByRole('heading')).toContainText(/^1 image compressed · .+ → /);
  });

  test('each finished file has a Save with its word, sized for a thumb, and long names open', async ({
    page,
    hasTouch,
    isMobile,
  }) => {
    await openTool(page, 'image/image-resizer');
    const long = 'a-photograph-with-a-very-long-descriptive-file-name-from-the-camera-roll.png';
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'wide.png', mimeType: 'image/png', buffer: makePng(400, 300) },
      { name: long, mimeType: 'image/png', buffer: makePng(300, 600) },
    ]);
    await page.getByRole('textbox', { name: 'Width' }).fill('200');
    await page.getByRole('textbox', { name: 'Height' }).fill('200');
    await page.getByRole('button', { name: 'Resize images' }).click();
    const bar = page.getByRole('region', { name: 'Result' });
    await expect(bar.getByText('2 files done', { exact: true })).toBeVisible();

    const rowSave = page.getByRole('button', { name: 'Save wide-200x150.png', exact: true });
    await expect(rowSave).toHaveText('Save');
    const [saved] = await Promise.all([page.waitForEvent('download'), press(rowSave, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('wide-200x150.png');

    // The whole name is in the page, however it is drawn.
    await expect(page.getByText(long, { exact: true })).toBeVisible();
    if (isMobile) {
      // Too long for a phone: its end stays in view, and a press shows all of it.
      const name = page.getByRole('button', { name: long, exact: true });
      await expect(name).toHaveAttribute('aria-expanded', 'false');
      const folded = await name.boundingBox();
      await name.tap();
      await expect(name).toHaveAttribute('aria-expanded', 'true');
      const open = await name.boundingBox();
      expect(open?.height ?? 0).toBeGreaterThan(folded?.height ?? 0);
      await expectAllTouchSized(page, 'image resizer after a run');
      await expectNoSidewaysScroll(page, 'image resizer with a long file name');
    }
  });

  test('on an iPhone a finished PDF is handed to the share sheet, not opened over the tool', async ({
    page,
    hasTouch,
  }) => {
    await standInForShareSheet(page);
    await pretendIphone(page);
    const bar = await mergeTwoPdfs(page);
    const requests = watchNetwork(page);
    let downloads = 0;
    page.on('download', () => (downloads += 1));

    const main = bar.getByRole('button', { name: /^Save or share first-merged\.pdf, / });
    await expect(main).toHaveText('Save or share');
    await expect(primaryButtons(page)).toHaveCount(2);
    await press(main, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['files']);
    expect(call?.files).toEqual([
      { name: 'first-merged.pdf', type: 'application/pdf', size: expect.any(Number), isFile: true },
    ]);
    expect(call?.url).toBeNull();
    expect(call?.text).toBeNull();
    expect(downloads).toBe(0);

    await page.waitForTimeout(300);
    // Handed to the device, not sent anywhere: no request, and no name in the address.
    expect(requests).toEqual([]);
    expect(page.url()).not.toContain('first');
    expect(page.url()).not.toContain('merged');
  });

  test('Ctrl or Command with Enter runs the tool, and with S saves what it made', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no Ctrl key');
    await openTool(page, 'pdf/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 500) },
    ]);
    const run = page.getByRole('button', { name: 'Merge PDFs' });
    // The keys are named where a mouse hovers, and declared for assistive technology.
    await expect(run).toHaveAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
    await expect(run).toHaveAttribute('title', /^Merge PDFs \((Ctrl\+Enter|⌘Return)\)$/);

    await page.keyboard.press('ControlOrMeta+Enter');
    const bar = page.getByRole('region', { name: 'Result' });
    const save = bar.getByRole('button', { name: /^Save first-merged\.pdf, / });
    await expect(save).toBeVisible();
    await expect(save).toHaveAttribute('title', /^Save \((Ctrl\+S|⌘S)\)$/);
    await expect(save).toHaveAttribute('aria-keyshortcuts', 'Control+S Meta+S');

    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      page.keyboard.press('ControlOrMeta+s'),
    ]);
    expect(saved.suggestedFilename()).toBe('first-merged.pdf');

    // While a name is being typed, the keys belong to the field: nothing is saved twice.
    await bar.getByRole('button', { name: 'Rename first-merged.pdf' }).click();
    let again = 0;
    page.on('download', () => (again += 1));
    await page.keyboard.press('ControlOrMeta+s');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    expect(again).toBe(0);
  });

  test('a touch screen is shown no keys it does not have', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'only where there is no mouse');
    const bar = await mergeTwoPdfs(page);
    const save = bar.getByRole('button', { name: /^Save first-merged\.pdf, / });
    expect(await save.getAttribute('title')).toBeNull();
  });
});

test.describe('custom layouts', () => {
  test('Compress PDF: Compress, Cancel and Save are one spot, and the bar says what was saved', async ({
    page,
    hasTouch,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    const watch = watchPage(page);
    await openTool(page, 'pdf/compress-pdf');
    await press(page.getByRole('button', { name: 'Try a sample PDF' }), hasTouch);
    await expect(page.getByText(/sample-site-survey\.pdf/)).toBeVisible();
    const run = page.getByRole('button', { name: 'Compress', exact: true });
    await expect(primaryButtons(page)).toHaveCount(1);
    const runBox = await run.boundingBox();
    await press(run, hasTouch);

    const bar = page.getByRole('region', { name: 'Result' });
    const save = bar.getByRole('button', { name: /^Save sample-site-survey-compressed\.pdf, / });
    await expect(save).toBeVisible({ timeout: 90_000 });
    await expect(bar.getByRole('heading')).toHaveText(/^PDF made \d+% smaller · .+ → .+$/);
    // Save is where Compress was, give or take the bar's own padding.
    const saveBox = await save.boundingBox();
    if (!isMobile) expect(Math.abs((saveBox?.x ?? 0) - (runBox?.x ?? 0))).toBeLessThan(80);
    await expect(primaryButtons(page)).toHaveCount(1);
    await expect(primaryButtons(page)).toHaveText('Save');
    await expect(bar.getByRole('button', { name: 'Compress again' })).toBeVisible();
    if (isMobile) await expect(bar).toBeInViewport();

    const [saved] = await Promise.all([page.waitForEvent('download'), press(save, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('sample-site-survey-compressed.pdf');
    expect((await readDownload(saved)).subarray(0, 5).toString()).toBe('%PDF-');

    // A changed option marks the result as made with the earlier settings.
    await page.getByRole('combobox', { name: 'Compression' }).selectOption('lossless');
    await expect(bar).toContainText('Made with your earlier settings.');
    await expect(primaryButtons(page)).toHaveText('Compress again');
    if (isMobile) await expectAllTouchSized(page, 'compress PDF after a run');
    await expectAccessible(page, 'compress PDF result bar');
    await expectNoSidewaysScroll(page, 'compress PDF result bar');
    watch.assertClean('compress PDF result bar');
  });

  test('text tools of their own design have the same bar', async ({ page, hasTouch }) => {
    await standInForClipboard(page);
    await openTool(page, 'text/lorem-ipsum-generator');
    await arrive(page);
    const lorem = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(lorem.getByRole('heading')).toContainText('Placeholder text ready');
    const text = await page
      .getByRole('textbox', { name: 'Generated placeholder text' })
      .inputValue();
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      press(lorem.getByRole('button', { name: /^Save lorem-ipsum\.txt/ }), hasTouch),
    ]);
    expect((await readDownload(saved)).toString()).toBe(text);
    await press(lorem.getByRole('button', { name: 'Copy', exact: true }), hasTouch);
    await expect.poll(() => copiedTexts(page)).toEqual([text]);

    await openTool(page, 'text/markdown-editor');
    const editor = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(editor).toHaveCount(0);
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(editor.getByRole('heading')).toContainText('Not saved as a file yet');
    const md = await savedFile(page, () =>
      press(editor.getByRole('button', { name: /^Save .+\.md, / }), hasTouch),
    );
    expect(md.name).toMatch(/\.md$/);
    await expect(editor.getByRole('heading')).toContainText('Saved as a file');
    await press(editor.getByRole('button', { name: 'More ways to save' }), hasTouch);
    const html = await savedFile(page, () =>
      press(page.getByRole('menuitem', { name: 'Save .html' }), hasTouch),
    );
    expect(html.name).toMatch(/\.html$/);
    expect(html.bytes.toString()).toMatch(/<!doctype html>/i);
  });
});

test.describe('controls under a finger', () => {
  const TOOLS = [
    'code/json-formatter',
    'image/image-resizer',
    'code/uuid-generator',
    'calc/unit-converter',
    'security/hash-generator',
    'design/css-gradient-generator',
    'pdf/compress-pdf',
    'text/lorem-ipsum-generator',
    'code/gitignore-generator',
  ];

  for (const id of TOOLS) {
    test(`${id}: everything that can be pressed is at least 44 px on a touch screen`, async ({
      page,
      hasTouch,
    }) => {
      test.skip(!hasTouch, 'measured where the pointer is a finger');
      await openTool(page, id);
      // Tap the non-interactive page heading to trigger first-interaction UI (such as the
      // lazy ResultBar) without WebKit's touch adjustment snapping a corner tap onto the
      // top-left header home link.
      await page.getByRole('heading', { level: 1 }).tap();
      await page.waitForTimeout(400);
      await expect(page).toHaveURL(new RegExp(`/${id}/(?:#.*)?$`));
      await expectAllTouchSized(page, id);
      await expectNoSidewaysScroll(page, id);
    });
  }

  test('a touch screen as wide as a laptop gets the same sizes', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'measured where the pointer is a finger');
    await page.setViewportSize({ width: 1180, height: 820 });
    const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
    test.skip(!coarse, 'this browser does not report a coarse pointer when emulating');
    await openTool(page, 'business/loan-calculator');
    await page.getByRole('heading', { level: 1 }).tap();
    await expect(page).toHaveURL(/\/business\/loan-calculator\/(?:#.*)?$/);
    await expect(page.getByRole('group', { name: 'Copy, share or print' })).toBeVisible();
    await expectAllTouchSized(page, 'loan calculator on a tablet');
  });
});
