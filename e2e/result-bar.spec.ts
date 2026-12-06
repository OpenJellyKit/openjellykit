import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  makePdf,
  makePng,
  openTool,
  readDownload,
  savedFile,
  unzip,
  watchPage,
} from './support';

/*
 * The result bar, in the two shells that have it, in every browser project:
 * where a finished result lands, how big its buttons are, what Save, Copy and
 * Share hand to the browser, and how it is reached without a mouse.
 *
 * The share sheet belongs to the operating system and cannot be opened in a
 * test, so `navigator.share` is stood in for where a test needs to see what
 * it is given. The tests that ask whether Share is offered use the browser's
 * own answer.
 */

type SharedCall = {
  keys: string[];
  files: { name: string; type: string; size: number; isFile: boolean }[];
  text: string | null;
  url: string | null;
};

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

const sharedCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { sharedCalls: SharedCall[] }).sharedCalls);

/** A tap where the project has a touch screen, a click where it has a mouse. */
async function press(locator: Locator, hasTouch: boolean) {
  await (hasTouch ? locator.tap() : locator.click());
}

/** The filled buttons on screen: there should only ever be one. */
const primaryButtons = (page: Page) =>
  page.getByRole('main').locator('button[class*="bg-accent "]:visible');

/** Wholly on screen, once the page has finished bringing it there. */
async function expectInView(locator: Locator) {
  await expect(locator).toBeInViewport({ ratio: 1 });
}

async function expectTouchSized(locator: Locator) {
  for (const button of await locator.all()) {
    const box = await button.boundingBox();
    const name = (await button.getAttribute('aria-label')) ?? (await button.textContent());
    expect(box?.height, `${name} is 44 px tall`).toBeGreaterThanOrEqual(44);
    expect(box?.width, `${name} is 44 px wide`).toBeGreaterThanOrEqual(44);
  }
}

async function resizeTwoImages(page: Page) {
  await openTool(page, 'image/image-resizer');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: makePng(400, 300) },
    { name: 'tall.png', mimeType: 'image/png', buffer: makePng(300, 600) },
  ]);
  await page.getByRole('textbox', { name: 'Width' }).fill('200');
  await page.getByRole('textbox', { name: 'Height' }).fill('200');
  await page.getByRole('button', { name: 'Resize images' }).click();
  const bar = page.getByRole('region', { name: 'Result' });
  await expect(bar.getByText('2 files done', { exact: true })).toBeVisible();
  return bar;
}

async function mergeTwoPdfs(page: Page) {
  await openTool(page, 'pdf/merge-pdf');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
    { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 500) },
  ]);
  await page.getByRole('button', { name: 'Merge PDFs' }).click();
  const bar = page.getByRole('region', { name: 'Result' });
  await expect(bar.getByText('Merged 2 files into one PDF', { exact: true })).toBeVisible();
  return bar;
}

async function formatJson(page: Page) {
  await openTool(page, 'code/json-formatter');
  await page.getByRole('textbox', { name: 'JSON' }).fill('{"b":1,"a":[1,2,3]}');
  const bar = page.getByRole('group', { name: 'Save, copy or share' });
  await expect(bar).toBeVisible();
  return bar;
}

test.describe('result bar, file shell', () => {
  test('a finished run lands on screen with one filled button, sized for a thumb', async ({
    page,
    isMobile,
  }) => {
    const watch = watchPage(page);
    const bar = await resizeTwoImages(page);

    // Nobody scrolled: on a phone the page brings the result into view itself.
    if (isMobile) await expectInView(bar);
    await expect(bar).toBeVisible();

    const save = bar.getByRole('button', {
      name: /^Save all as ZIP: resized-images\.zip, 2 files/,
    });
    await expect(save).toHaveText('Save all as ZIP');
    await expect(primaryButtons(page)).toHaveCount(2); // Save and its caret are one split button
    await expect(primaryButtons(page).first()).toHaveText('Save all as ZIP');
    await expect(primaryButtons(page).last()).toHaveAccessibleName('More ways to save');
    // Save is thumb-sized everywhere; on a phone, so is every other control in the bar.
    await expectTouchSized(isMobile ? bar.getByRole('button') : save);
    // The old place for the totals is gone: they are said once, in the bar.
    await expect(page.getByText('2 files done', { exact: true })).toHaveCount(1);
    await expectAccessible(page, 'file result bar');
    await expectNoSidewaysScroll(page, 'file result bar');
    watch.assertClean('result bar after a run');
  });

  test('on a touch screen wider than a phone, a tablet, every control is still 44 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const bar = await resizeTwoImages(page);
    const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
    await bar.getByRole('button', { name: 'Rename resized-images.zip' }).click();
    const field = bar.getByRole('textbox', { name: 'File name' });
    await expect(field).toBeFocused();
    if (coarse) {
      await expectTouchSized(bar.getByRole('button'));
      const box = await field.boundingBox();
      expect(box?.height, 'the name field is 44 px tall').toBeGreaterThanOrEqual(44);
    }
  });

  test('says how sizes changed only where a percentage is honest', async ({ page }) => {
    const bar = await resizeTwoImages(page);
    // PNG in, PNG out, one for one: the same thing, smaller or larger.
    await expect(bar.getByRole('heading')).toContainText(
      / → .+, (\d+% (smaller|larger)|about the same size)$/,
    );

    // One picture cut into three is not the same thing made smaller: no percentage.
    await openTool(page, 'image/image-splitter');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'pano.png', mimeType: 'image/png', buffer: makePng(90, 30) });
    await page.getByRole('button', { name: 'Split image' }).click();
    const tiles = page.getByRole('region', { name: 'Result' });
    await expect(tiles.getByRole('heading')).toContainText('3 files made');
    await expect(tiles.getByRole('heading')).not.toContainText('%');
  });

  test('Save writes the ZIP, the menu saves each file, and a new name sticks', async ({
    page,
    hasTouch,
    browserName,
  }) => {
    const bar = await resizeTwoImages(page);

    const [zip] = await Promise.all([
      page.waitForEvent('download'),
      press(bar.getByRole('button', { name: /^Save all as ZIP/ }), hasTouch),
    ]);
    expect(zip.suggestedFilename()).toBe('resized-images.zip');
    expect(Object.keys(unzip(await readDownload(zip))).sort()).toEqual([
      'tall-100x200.png',
      'wide-200x150.png',
    ]);

    // Rename with the keyboard alone: Enter opens the field, Enter keeps the name.
    const pencil = bar.getByRole('button', { name: 'Rename resized-images.zip' });
    await pencil.focus();
    await page.keyboard.press('Enter');
    const field = bar.getByRole('textbox', { name: 'File name' });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('resized-images');
    await field.fill('holiday / photos.zip');
    await page.keyboard.press('Enter');
    await expect(bar.getByRole('button', { name: 'Rename holiday photos.zip' })).toBeFocused();

    // Escape leaves the name as it was.
    await page.keyboard.press('Enter');
    await bar.getByRole('textbox', { name: 'File name' }).fill('thrown away');
    await page.keyboard.press('Escape');
    await expect(bar.getByRole('button', { name: 'Rename holiday photos.zip' })).toBeFocused();

    const renamed = await savedFile(page, () =>
      press(bar.getByRole('button', { name: /^Save all as ZIP: holiday photos\.zip/ }), hasTouch),
    );
    // The tool offers the exact space-separated name via <a download>; WebKit on Linux replaces
    // spaces with underscores in Download.suggestedFilename().
    expect(renamed.name).toBe('holiday photos.zip');
    expect(renamed.savedAs).toBe(
      browserName === 'webkit' && process.platform === 'linux'
        ? 'holiday_photos.zip'
        : 'holiday photos.zip',
    );
    expect(Object.keys(unzip(renamed.bytes)).sort()).toEqual([
      'tall-100x200.png',
      'wide-200x150.png',
    ]);

    // The menu, from the keyboard.
    const caret = bar.getByRole('button', { name: 'More ways to save' });
    await caret.focus();
    await page.keyboard.press('Enter');
    const each = bar.getByRole('menuitem', { name: 'Save each file' });
    await expect(each).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(each).toHaveCount(0);
    await expect(caret).toBeFocused();

    const names: string[] = [];
    page.on('download', (download) => names.push(download.suggestedFilename()));
    await press(caret, hasTouch);
    await press(bar.getByRole('menuitem', { name: 'Save each file' }), hasTouch);
    await expect.poll(() => [...names].sort()).toEqual(['tall-100x200.png', 'wide-200x150.png']);
  });

  test('Share hands the files themselves to the share sheet, and nothing to the network', async ({
    page,
    hasTouch,
  }) => {
    await standInForShareSheet(page);
    const bar = await resizeTwoImages(page);
    const before = page.url();

    // Said before the first share, in the place it happens.
    await expect(bar).toContainText(
      'The files go from this device straight to the app you pick. This site never receives them.',
    );

    const requests: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    const share = bar.getByRole('button', { name: 'Share 2 files' });
    await expect(share).toHaveText('Share');
    await press(share, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);

    const [call] = await sharedCalls(page);
    // Real File objects with the outputs' names and types; no link, no text.
    expect(call?.keys).toEqual(['files']);
    expect(call?.url).toBeNull();
    expect(call?.text).toBeNull();
    expect(call?.files.map((file) => [file.name, file.type, file.isFile])).toEqual([
      ['wide-200x150.png', 'image/png', true],
      ['tall-100x200.png', 'image/png', true],
    ]);
    expect(call?.files.every((file) => file.size > 0)).toBe(true);

    // Nothing was uploaded, and no file name found its way into the address.
    await page.waitForTimeout(500);
    expect(requests).toEqual([]);
    expect(page.url()).toBe(before);
    expect(page.url()).not.toMatch(/wide|tall|png/);

    // Used once: the explanation has done its job and stays away.
    await expect(bar).not.toContainText('This site never receives');
    const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(stored).not.toMatch(/wide|tall/);
    // Remembering that is something the site stores, so the privacy page says so.
    expect(stored).toContain('share-note-seen');
    await page.goto('/privacy/');
    await expect(page.getByRole('main')).toContainText(
      'whether you have seen the note that explains Share',
    );
  });

  test('Share is offered exactly where the browser says it can share these files', async ({
    page,
  }) => {
    const bar = await resizeTwoImages(page);
    const browserCanShare = await page.evaluate(() => {
      const files = ['wide-200x150.png', 'tall-100x200.png'].map(
        (name) => new File(['x'], name, { type: 'image/png' }),
      );
      return (
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files })
      );
    });
    await expect(bar.getByRole('button', { name: /^Share/ })).toHaveCount(browserCanShare ? 1 : 0);
    // No explanation of a button that is not there.
    if (!browserCanShare) await expect(bar).not.toContainText('share sheet');
  });

  test('one merged file: Save, the file name and Copy-free actions, by touch or mouse', async ({
    page,
    hasTouch,
    isMobile,
    browserName,
  }) => {
    await standInForShareSheet(page);
    const bar = await mergeTwoPdfs(page);
    if (isMobile) await expectInView(bar);

    await expect(primaryButtons(page)).toHaveCount(1);
    const save = bar.getByRole('button', { name: /^Save first-merged\.pdf, / });
    await expect(save).toHaveText('Save');
    await expectTouchSized(isMobile ? bar.getByRole('button') : save);
    // A PDF is not something a clipboard takes.
    await expect(bar.getByRole('button', { name: /^Copy/ })).toHaveCount(0);

    const [saved] = await Promise.all([page.waitForEvent('download'), press(save, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('first-merged.pdf');
    expect((await readDownload(saved)).subarray(0, 5).toString()).toBe('%PDF-');

    await press(bar.getByRole('button', { name: 'Share first-merged.pdf' }), hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['files']);
    expect(call?.files.map((file) => [file.name, file.type, file.isFile])).toEqual([
      ['first-merged.pdf', 'application/pdf', true],
    ]);

    // Dragging the file out works in desktop Chromium only, so only it is offered the handle.
    const handle = bar.getByRole('button', { name: 'Download first-merged.pdf' });
    if (browserName === 'chromium' && !isMobile) {
      await expect(handle).toHaveAttribute('draggable', 'true');
      await expect(handle).toHaveAttribute('title', 'Drag to your desktop or into another app');
      const carried = await handle.evaluate((node) => {
        const transfer = new DataTransfer();
        node.dispatchEvent(new DragEvent('dragstart', { dataTransfer: transfer, bubbles: true }));
        return transfer.getData('DownloadURL');
      });
      // The file's type and name, and an address in this tab's memory: nothing on a server.
      expect(carried).toMatch(/^application\/pdf:first-merged\.pdf:blob:/);
    } else {
      await expect(handle).not.toHaveAttribute('draggable', 'true');
      await expect(handle).not.toHaveAttribute('title');
    }

    // The run button moved into the bar and stepped back.
    await expect(bar.getByRole('button', { name: 'Merge PDFs again' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Merge PDFs', exact: true })).toHaveCount(0);
  });

  test('keyboard: focus follows the run to the result, then Tab walks the bar in order', async ({
    page,
  }) => {
    await openTool(page, 'pdf/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
    ]);
    await page.getByRole('button', { name: 'Merge PDFs' }).focus();
    await page.keyboard.press('Enter');

    const bar = page.getByRole('region', { name: 'Result' });
    const heading = bar.getByRole('heading');
    await expect(heading).toHaveText(/^Merged 2 files into one PDF/);
    // Focus was on the button that started the run, so it is taken to the result.
    await expect(heading).toBeFocused();

    const order: string[] = [];
    for (let step = 0; step < 4; step += 1) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent ??
            '',
        ),
      );
    }
    expect(order[0]).toBe('Download first-merged.pdf');
    expect(order[1]).toBe('Rename first-merged.pdf');
    expect(order[2]).toMatch(/^Save first-merged\.pdf, /);
    expect(order.slice(3).join(' ')).toMatch(/Share first-merged\.pdf|Merge PDFs again/);
  });

  test('changing an option afterwards marks the result as made with earlier settings', async ({
    page,
    hasTouch,
  }) => {
    const bar = await resizeTwoImages(page);
    await page.getByRole('textbox', { name: 'Width' }).fill('100');
    await expect(bar.getByRole('heading')).toContainText('Made with your earlier settings.');
    await expect(bar).toHaveAttribute('data-status', 'stale');

    // Running again is now the filled button; Save is still there for what exists.
    const again = bar.getByRole('button', { name: 'Resize images again' });
    await expect(primaryButtons(page)).toHaveCount(1);
    await expect(primaryButtons(page)).toHaveText('Resize images again');
    await expect(bar.getByRole('button', { name: /^Save all as ZIP/ })).toBeVisible();
    await expectAccessible(page, 'stale result bar');

    await press(again, hasTouch);
    await expect(bar).toHaveAttribute('data-status', 'done');
    await expect(bar.getByRole('heading')).not.toContainText('earlier settings');
  });

  test('a file that fails beside one that works: the bar says so and leads to it', async ({
    page,
    hasTouch,
  }) => {
    await openTool(page, 'image/image-resizer');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'good.png', mimeType: 'image/png', buffer: makePng(400, 300) },
      { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
    ]);
    await page.getByRole('textbox', { name: 'Width' }).fill('200');
    await page.getByRole('button', { name: 'Resize images' }).click();

    const bar = page.getByRole('region', { name: 'Result' });
    await expect(bar.getByRole('heading')).toContainText('1 of 2 files done');
    await expect(bar.getByRole('heading')).toContainText('1 failed');
    await expect(bar).toHaveAttribute('data-status', 'partial');

    await press(bar.getByRole('button', { name: 'Show the problem' }), hasTouch);
    const row = page.locator('li[data-status="error"]');
    await expect(row).toBeFocused();
    await expect(row).toContainText('broken.png');
    await expect(row).toBeInViewport();

    // Save acts on the one that worked.
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      press(bar.getByRole('button', { name: /^Save good/ }), hasTouch),
    ]);
    expect(saved.suggestedFilename()).toMatch(/^good.*\.png$/);
  });
});

test.describe('result bar, text shell', () => {
  test('appears with the output, under it, without moving the page', async ({ page, isMobile }) => {
    const watch = watchPage(page);
    await openTool(page, 'code/json-formatter');
    // Nothing yet: no empty box.
    await expect(page.locator('[data-result-bar]')).toHaveCount(0);

    const scrolledBefore = await page.evaluate(() => window.scrollY);
    const bar = await formatJson(page);
    await expect(bar.getByRole('heading')).toHaveText('Done');
    await expect(bar).toContainText('formatted.json');
    // Typing is not a run: the page stays where the person is working.
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolledBefore);

    const output = page.getByRole('region', { name: 'Result' });
    const [paneBox, barBox] = await Promise.all([output.boundingBox(), bar.boundingBox()]);
    expect(barBox?.y).toBeGreaterThanOrEqual((paneBox?.y ?? 0) + (paneBox?.height ?? 0));

    await expect(primaryButtons(page)).toHaveCount(1);
    await expect(primaryButtons(page)).toHaveText('Save');
    if (isMobile) await expectTouchSized(bar.getByRole('button'));
    await expectAccessible(page, 'text result bar');
    await expectNoSidewaysScroll(page, 'text result bar');

    // Output that cannot be made is not a result.
    await page.getByRole('textbox', { name: 'JSON' }).fill('{"b":');
    await expect(page.locator('[data-result-bar]')).toHaveCount(0);
    watch.assertClean('text result bar');
  });

  test('Save, Copy and Share each carry the output, and their word', async ({ page, hasTouch }) => {
    await standInForShareSheet(page);
    await page.addInitScript(() => {
      const copied: string[] = [];
      (window as unknown as { copiedTexts: string[] }).copiedTexts = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => void copied.push(text) },
      });
    });
    const bar = await formatJson(page);
    const formatted = '{\n  "b": 1,\n  "a": [\n    1,\n    2,\n    3\n  ]\n}';

    const save = bar.getByRole('button', { name: /^Save formatted\.json, / });
    await expect(save).toHaveText('Save');
    const [saved] = await Promise.all([page.waitForEvent('download'), press(save, hasTouch)]);
    expect(saved.suggestedFilename()).toBe('formatted.json');
    expect((await readDownload(saved)).toString()).toBe(formatted);

    const copy = bar.getByRole('button', { name: 'Copy result' });
    await expect(copy).toHaveText('Copy');
    await press(copy, hasTouch);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { copiedTexts: string[] }).copiedTexts))
      .toEqual([formatted]);
    await expect(page.getByText('Copied to clipboard')).toBeVisible();

    const requests: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    const share = bar.getByRole('button', { name: 'Share this text' });
    await expect(share).toHaveText('Share');
    await press(share, hasTouch);
    await expect.poll(() => sharedCalls(page)).toHaveLength(1);
    const [call] = await sharedCalls(page);
    expect(call?.keys).toEqual(['text']);
    expect(call?.text).toBe(formatted);
    expect(call?.url).toBeNull();
    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    expect(page.url()).not.toContain('%22b%22');
  });

  test('the old icon buttons are gone from the output pane, and the bar follows the options', async ({
    page,
  }) => {
    const bar = await formatJson(page);
    const output = page.getByRole('region', { name: 'Result' });
    await expect(output.getByRole('button')).toHaveCount(0);

    await page.getByText('Minify', { exact: true }).click();
    await expect(bar).toContainText('minified.json');
    await expect(bar.getByRole('button', { name: /^Save minified\.json, 19 B$/ })).toBeVisible();
  });
  test('output that is there on arrival can be saved at once; the bar comes at the first sign of a person', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await openTool(page, 'data/mock-data-generator');
    const output = page.getByRole('textbox', { name: 'Data' });
    await expect(output).not.toHaveValue('');
    await page.waitForLoadState('networkidle');

    // Nobody has touched the page: the bar's code has not been fetched, and
    // the result still has its plain ways out.
    await expect(page.locator('[data-result-bar]')).toHaveCount(0);
    const plainSave = page.getByRole('main').getByRole('button', { name: 'Save', exact: true });
    await expect(plainSave).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Copy', exact: true }),
    ).toBeVisible();
    await expect(primaryButtons(page)).toHaveCount(1);
    const expected = await output.inputValue();
    // Dispatched, not clicked: a click would itself be the sign of a person.
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      plainSave.dispatchEvent('click'),
    ]);
    expect(saved.suggestedFilename()).toMatch(/^mock-data\./);
    expect((await readDownload(saved)).toString()).toBe(expected);
    await expect(page.locator('[data-result-bar]')).toHaveCount(0);

    // A key is pressed: the bar arrives and takes over, with the same result.
    await page.keyboard.press('Tab');
    const bar = page.getByRole('group', { name: 'Save, copy or share' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button', { name: /^Save mock-data\./ })).toBeVisible();
    await expect(primaryButtons(page)).toHaveCount(1);
    watch.assertClean('result on arrival');
  });
});
