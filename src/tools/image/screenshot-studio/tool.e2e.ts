import type { Page } from '@playwright/test';
import {
  canEncode,
  decodedRed,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  jpegSize,
  makeHeic,
  makePng,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const ID = 'image/screenshot-studio';

/** makePng's red channel runs from 0 at the left edge to 255 at the right. */
const redAt = (x: number, width: number) => Math.round((x / (width - 1)) * 255);

const stage = (page: Page) => page.locator('[data-studio-stage]');
const size = (page: Page) => page.locator('[data-studio-size]');
const count = (page: Page) => page.locator('[data-studio-count]');
const pane = (page: Page, name: 'Studio' | 'Background' | 'Frame' | 'Output') =>
  page.getByRole('region', { name, exact: true });
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const savePng = (page: Page) =>
  savedFile(page, () => page.getByRole('button', { name: /^Save .+\.png/ }).click());

async function give(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
  await expect(pane(page, 'Studio')).toContainText(name, { timeout: 30_000 });
}

/** Sets a slider to its lowest value, the way a keyboard does. */
async function toZero(page: Page, name: string) {
  await page.getByLabel(name, { exact: true }).focus();
  await page.keyboard.press('Home');
}

/** Clicks a point of the stage, given as fractions of its box, wherever the page has scrolled. */
async function clickStage(page: Page, fx: number, fy: number) {
  await stage(page).scrollIntoViewIfNeeded();
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('the stage has no box');
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

/** Presses at one point of the stage and lets go at another, both as fractions of its box. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  // The layer that follows the pointer arrives when the studio is first reached for.
  await expect(page.locator('[data-studio-surface]')).toBeVisible();
  await stage(page).scrollIntoViewIfNeeded();
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('the stage has no box');
  const at = ([fx, fy]: [number, number]) => [box.x + box.width * fx, box.y + box.height * fy];
  const [x0 = 0, y0 = 0] = at(from);
  const [x1 = 0, y1 = 0] = at(to);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 3 });
  await page.mouse.move(x1, y1, { steps: 3 });
  await page.mouse.up();
}

test('opens with a sample on a backdrop and saves it at the stated size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await expect(
    page.getByRole('img', { name: 'sample-screenshot.png on its backdrop', exact: true }),
  ).toBeVisible();
  // 1440 × 900 with a tenth of the shorter side around it.
  await expect(size(page)).toHaveText('1,620 × 1,080 px');
  await expect(count(page)).toHaveText('No annotations');
  await expectAccessible(page, 'the studio with the sample on its stage');
  await expectNoSidewaysScroll(page, 'the studio with the sample on its stage');

  const file = await savePng(page);
  expect(file.name).toBe('sample-screenshot-studio.png');
  expect(pngSize(file.bytes)).toEqual({ width: 1620, height: 1080 });

  // A window bar adds its height; a fixed shape grows the canvas around the same frame; 2×
  // doubles every pixel.
  await pane(page, 'Frame').getByText('Dark', { exact: true }).click();
  await expect(size(page)).toHaveText('1,620 × 1,126 px');
  await pane(page, 'Frame').getByRole('button', { name: '1:1', exact: true }).click();
  await expect(size(page)).toHaveText('1,620 × 1,620 px');
  await pane(page, 'Output').getByText('2×', { exact: true }).click();
  await expect(size(page)).toHaveText('3,240 × 3,240 px');
  const doubled = await savePng(page);
  expect(pngSize(doubled.bytes)).toEqual({ width: 3240, height: 3240 });
  watch.assertClean();
});

test('keeps an uploaded screenshot pixel for pixel, and hides what is covered', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'tile.png', makePng(200, 120));
  // 200 × 120 with a tenth of the shorter side, 12 px, around it.
  await expect(size(page)).toHaveText('224 × 144 px');

  // With nothing around it, the picture is the screenshot itself.
  await pane(page, 'Background').getByText('None', { exact: true }).click();
  await toZero(page, 'Padding');
  await toZero(page, 'Corner radius');
  await toZero(page, 'Shadow');
  await expect(size(page)).toHaveText('200 × 120 px');
  const plain = await savePng(page);
  expect(plain.name).toBe('tile-studio.png');
  expect(pngSize(plain.bytes)).toEqual({ width: 200, height: 120 });
  const untouched = await decodedRed(page, plain.bytes);
  const middle = 60 * 200;
  expect(untouched.red[0]).toBe(0);
  expect(untouched.red[middle + 50]).toBe(redAt(50, 200));
  expect(untouched.red[199]).toBe(255);

  // Pixels: the left half becomes coarse squares, so far fewer shades cross it.
  await tool(page, 'Blur or redact an area').click();
  await drag(page, [0.05, 0.1], [0.5, 0.9]);
  await expect(count(page)).toHaveText('1 annotation');
  await expect(page.getByRole('button', { name: /^Hidden area, / })).toBeVisible();
  const shades = (red: number[], from: number, to: number) =>
    new Set(red.slice(middle + from, middle + to)).size;
  expect(shades(untouched.red, 20, 90)).toBeGreaterThan(60);
  const pixelated = await decodedRed(page, (await savePng(page)).bytes);
  expect(shades(pixelated.red, 20, 90)).toBeLessThan(20);
  // Outside the area nothing changed.
  expect(pixelated.red[middle + 150]).toBe(redAt(150, 200));
  expect(pixelated.red[middle + 199]).toBe(255);

  // Solid: one flat block, with none of the original left in it.
  await pane(page, 'Studio').getByText('Solid', { exact: true }).click();
  await expect(page.getByRole('button', { name: /^Save .+\.png/ })).toBeVisible();
  const covered = await decodedRed(page, (await savePng(page)).bytes);
  expect(shades(covered.red, 20, 90)).toBe(1);
  expect(covered.red[middle + 50]).toBe(0x16);
  expect(covered.red[middle + 150]).toBe(redAt(150, 200));
  watch.assertClean();
});

test('draws an arrow and numbered steps, undoes, removes and clears', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'shot.png', makePng(800, 600));
  // 800 × 600 with 60 px around it.
  await expect(size(page)).toHaveText('920 × 720 px');

  await tool(page, 'Arrow').click();
  await drag(page, [0.2, 0.5], [0.45, 0.5]);
  await expect(count(page)).toHaveText('1 annotation');
  const arrow = page.getByRole('button', { name: /^Arrow, pointing at / });
  const label = (await arrow.getAttribute('aria-label')) ?? '';
  const [, tipX = '', tipY = ''] =
    /pointing at (\d+) px from the left and (\d+) px from the top/.exec(label) ?? [];
  expect(Math.abs(Number(tipX) - 354)).toBeLessThanOrEqual(3);
  expect(Math.abs(Number(tipY) - 300)).toBeLessThanOrEqual(3);

  await tool(page, 'Step badge').click();
  await clickStage(page, 0.3, 0.25);
  await clickStage(page, 0.7, 0.25);
  await clickStage(page, 0.7, 0.75);
  await expect(count(page)).toHaveText('4 annotations');
  await expect(page.getByRole('button', { name: /^Step 3, / })).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'shot.png on its backdrop, with 4 annotations' }),
  ).toBeVisible();
  await expectAccessible(page, 'the studio with annotations on the stage');
  await expectNoSidewaysScroll(page, 'the studio with annotations on the stage');

  // What is saved is what the stage shows: the shaft of the arrow, in the chosen red, lies on
  // the row it was drawn along, 40 px behind its tip.
  const file = await savePng(page);
  expect(file.name).toBe('shot-studio.png');
  expect(pngSize(file.bytes)).toEqual({ width: 920, height: 720 });
  const { red } = await decodedRed(page, file.bytes);
  expect(red[(60 + Number(tipY)) * 920 + 60 + Number(tipX) - 40]).toBe(0xe5);
  // The backdrop's own pixels are still there beside it.
  expect(red[(60 + Number(tipY) + 40) * 920 + 60 + Number(tipX) - 40]).toBe(
    redAt(Number(tipX) - 40, 800),
  );

  // Undo takes back the last badge; removing the first renumbers the one that is left.
  await page.getByRole('button', { name: 'Undo the last change' }).click();
  await expect(count(page)).toHaveText('3 annotations');
  await expect(page.getByRole('button', { name: /^Step 3, / })).toHaveCount(0);
  await tool(page, 'Select and move').click();
  await clickStage(page, 0.3, 0.25);
  await expect(page.getByRole('button', { name: /^Step 1, / })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Remove the selected annotation' }).click();
  await expect(count(page)).toHaveText('2 annotations');
  await expect(page.getByRole('button', { name: /^Step 2, / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Step 1, / })).toBeVisible();

  await page.getByRole('button', { name: 'Clear all annotations' }).click();
  await expect(count(page)).toHaveText('No annotations');
  await page.getByRole('button', { name: 'Undo the last change' }).click();
  await expect(count(page)).toHaveText('2 annotations');
  watch.assertClean();
});

test('adds, moves, resizes and removes a mark from the keyboard', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'shot.png', makePng(800, 600));

  await tool(page, 'Highlight box').focus();
  await page.keyboard.press('Enter');
  const mark = page.getByRole('button', { name: /^Highlight box, / });
  await expect(mark).toBeFocused();
  // A quarter of the width by a seventh of the height, in the middle of the screenshot.
  await expect(mark).toHaveAccessibleName(
    /^Highlight box, 192 × 84 px, 304 px from the left and 258 px from the top/,
  );
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(mark).toHaveAccessibleName(/192 × 84 px, 314 px from the left and 257 px from/);
  await page.keyboard.press('Alt+Shift+ArrowRight');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(mark).toHaveAccessibleName(/202 × 85 px, 314 px from the left and 257 px from/);
  await expect(mark).toBeFocused();

  // A run of arrow keys is one step to undo, not one per key.
  await page.getByRole('button', { name: 'Undo the last change' }).click();
  await expect(mark).toHaveAccessibleName(/192 × 84 px, 304 px from the left and 258 px from/);

  await mark.focus();
  await page.keyboard.press('Delete');
  await expect(count(page)).toHaveText('No annotations');
  await expect(tool(page, 'Highlight box')).toBeFocused();
  watch.assertClean();
});

test('saves JPEG and WebP, and names the file after the screenshot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'Dashboard.png', makePng(400, 300));
  await expect(size(page)).toHaveText('460 × 360 px');

  await page.getByLabel('Save as').selectOption('jpeg');
  await expect(page.getByLabel('Quality', { exact: true })).toBeVisible();
  const jpeg = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.jpg/ }).click(),
  );
  expect(jpeg.name).toBe('Dashboard-studio.jpg');
  expect(jpegSize(jpeg.bytes)).toEqual({ width: 460, height: 360 });

  // Offered only where the browser really writes it: Safari's engine does not.
  const webp = page.getByLabel('Save as').locator('option[value="webp"]');
  if (await canEncode(page, 'image/webp')) {
    await page.getByLabel('Save as').selectOption('webp');
    const file = await savedFile(page, () =>
      page.getByRole('button', { name: /^Save .+\.webp/ }).click(),
    );
    expect(file.name).toBe('Dashboard-studio.webp');
    expect(file.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
  } else {
    await expect(webp).toHaveCount(0);
  }
  watch.assertClean();
});

test('a pasted screenshot replaces the one on the stage, and the sample comes back', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await expect(size(page)).toHaveText('1,620 × 1,080 px');

  await page.evaluate(
    ({ name, type, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([bytes], name, { type }));
      const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
      // Firefox gives a scripted paste event an empty clipboard of its own.
      if (event.clipboardData !== clipboardData) {
        Object.defineProperty(event, 'clipboardData', { value: clipboardData });
      }
      (document.activeElement ?? document.body).dispatchEvent(event);
    },
    { name: 'pasted.png', type: 'image/png', base64: makePng(300, 200).toString('base64') },
  );
  await expect(pane(page, 'Studio')).toContainText('pasted.png · 300 × 200 px');
  await expect(size(page)).toHaveText('340 × 240 px');

  await page.getByRole('button', { name: 'Try sample screenshot instead' }).click();
  await expect(size(page)).toHaveText('1,620 × 1,080 px');
  await expect(pane(page, 'Studio')).toContainText('This is a sample.');
  watch.assertClean();
});

test('frames an iPhone HEIC screenshot in every browser, the right way up', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'capture.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32, { rotation: 90 }),
  });
  // Turned upright by the decoder: 32 wide, 48 tall, with 3 px around it.
  await expect(size(page)).toHaveText('38 × 54 px', { timeout: 30_000 });
  const file = await savePng(page);
  expect(file.name).toBe('capture-studio.png');
  expect(pngSize(file.bytes)).toEqual({ width: 38, height: 54 });
  watch.assertClean();
});
