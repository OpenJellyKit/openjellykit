import type { Page } from '@playwright/test';
import {
  decodedRed,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  makeHeic,
  makePng,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const ID = 'image/image-cropper';

/** makePng's red channel runs from 0 at the left edge to 255 at the right. */
const redAt = (x: number, width: number) => Math.round((x / (width - 1)) * 255);

async function give(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
  await expect(page.locator('[data-crop-box]')).toBeVisible({ timeout: 30_000 });
}

const field = (page: Page, name: 'X' | 'Y' | 'Width' | 'Height') =>
  page.getByLabel(name, { exact: true });
const output = (page: Page) => page.getByRole('region', { name: 'Output' });
const savePng = (page: Page) =>
  savedFile(page, () => page.getByRole('button', { name: /^Save .+\.png/ }).click());

test('crops to typed pixel values and saves exactly those pixels', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'tile.png', makePng(64, 48));
  await expect(output(page)).toContainText('64 × 48 px');
  await expect(output(page)).toContainText('The whole picture');

  await field(page, 'Width').fill('32');
  await field(page, 'Height').fill('24');
  await field(page, 'X').fill('16');
  await field(page, 'Y').fill('8');
  await expect(output(page)).toContainText('32 × 24 px');
  await expect(output(page)).toContainText('4:3');
  await expect(output(page)).toContainText('−32 × −24 px, 25% of the pixels');

  const file = await savePng(page);
  expect(file.name).toBe('tile-cropped.png');
  expect(pngSize(file.bytes)).toEqual({ width: 32, height: 24 });
  // Not resampled: the first and last columns are the source's columns 16 and 47.
  const { red } = await decodedRed(page, file.bytes);
  expect(red[0]).toBe(redAt(16, 64));
  expect(red[31]).toBe(redAt(47, 64));
  watch.assertClean();
});

test('holds a locked ratio, and turns it with the picture', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'photo.png', makePng(400, 300));

  await page.getByRole('button', { name: '16:9', exact: true }).click();
  await expect(output(page)).toContainText('400 × 225 px');
  await expect(field(page, 'Y')).toHaveValue('38');
  // Typing one side sets the other.
  await field(page, 'Width').fill('160');
  await expect(field(page, 'Height')).toHaveValue('90');

  await page.getByRole('button', { name: 'Swap aspect to 9:16' }).click();
  await expect(page.getByRole('button', { name: '9:16', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(output(page)).toContainText('9:16');

  // A quarter turn keeps the same pixels selected, so the shape turns back to 16:9.
  const before = await field(page, 'Width').inputValue();
  await page.getByRole('button', { name: 'Rotate right 90°' }).click();
  await expect(page.getByRole('region', { name: 'Picture' })).toContainText('300 × 400 px');
  await expect(field(page, 'Height')).toHaveValue(before);
  await expect(page.getByRole('button', { name: '16:9', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'Reset the crop' }).click();
  await expect(output(page)).toContainText('400 × 300 px');
  await expect(page.getByRole('button', { name: 'Free', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  watch.assertClean();
});

test('rotates and mirrors the pixels that are saved', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'tile.png', makePng(64, 48));

  // Clockwise: the source's left edge (red 0) becomes the top, its right edge the bottom.
  await page.getByRole('button', { name: 'Rotate right 90°' }).click();
  await expect(output(page)).toContainText('48 × 64 px');
  const turned = await savePng(page);
  expect(pngSize(turned.bytes)).toEqual({ width: 48, height: 64 });
  const upright = await decodedRed(page, turned.bytes);
  expect(upright.red[0]).toBe(0);
  expect(upright.red[63 * 48]).toBe(255);

  await page.getByRole('button', { name: 'Flip vertical' }).click();
  await expect(page.getByRole('button', { name: /^Save .+\.png/ })).toBeVisible();
  const flipped = await decodedRed(page, (await savePng(page)).bytes);
  expect(flipped.red[0]).toBe(255);
  expect(flipped.red[63 * 48]).toBe(0);
  watch.assertClean();
});

test('resizes by dragging a corner and moves with the arrow keys', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await give(page, 'photo.png', makePng(400, 300));

  const stage = page.locator('[data-crop-stage]');
  await stage.scrollIntoViewIfNeeded();
  const box = await stage.boundingBox();
  if (!box) throw new Error('the stage has no box');
  // From the bottom right corner to the middle of the picture.
  await page.mouse.move(box.x + box.width, box.y + box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();

  const width = Number(await field(page, 'Width').inputValue());
  const height = Number(await field(page, 'Height').inputValue());
  expect(Math.abs(width - 200)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - 150)).toBeLessThanOrEqual(2);
  await expect(field(page, 'X')).toHaveValue('0');

  const crop = page.getByRole('button', { name: /^Crop area/ });
  await crop.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(field(page, 'X')).toHaveValue('10');
  await expect(field(page, 'Y')).toHaveValue('1');
  await page.keyboard.press('Alt+ArrowRight');
  await expect(field(page, 'Width')).toHaveValue(String(width + 1));
  // The edge stops it: a selection cannot leave the picture.
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Shift+ArrowUp');
  await expect(field(page, 'Y')).toHaveValue('0');

  await expectAccessible(page, 'the cropper with a picture open');
  await expectNoSidewaysScroll(page, 'the cropper with a picture open');
  watch.assertClean();
});

test('opens the sample, and a pasted picture replaces it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await page.getByRole('button', { name: 'Try a sample picture' }).click();
  await expect(page.locator('[data-crop-box]')).toBeVisible();
  await expect(output(page)).toContainText('1,200 × 800 px');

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
    { name: 'pasted.png', type: 'image/png', base64: makePng(80, 60).toString('base64') },
  );
  await expect(output(page)).toContainText('80 × 60 px');
  await expect(page.getByRole('region', { name: 'Picture' })).toContainText('pasted.png');
  watch.assertClean();
});

test('crops an iPhone HEIC photo in every browser, the right way up', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'portrait.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32, { rotation: 90 }),
  });
  // Turned upright by the decoder: 32 wide, 48 tall.
  await expect(output(page)).toContainText('32 × 48 px', { timeout: 30_000 });
  await page.getByRole('button', { name: '1:1', exact: true }).click();
  await expect(output(page)).toContainText('32 × 32 px');
  // No browser writes HEIC: "Same as original" saves a PNG.
  const file = await savePng(page);
  expect(file.name).toBe('portrait-cropped.png');
  expect(pngSize(file.bytes)).toEqual({ width: 32, height: 32 });
  watch.assertClean();
});
