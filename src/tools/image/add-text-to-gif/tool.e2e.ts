import { composeGif, readGif } from '@/engines/gif-decode';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

const WIDTH = 120;
const HEIGHT = 80;
const COLORS = [
  [40, 60, 200],
  [200, 40, 40],
  [40, 160, 60],
] as const;
const DELAYS = [50, 120, 300];

const u16 = (value: number) => [value & 0xff, (value >> 8) & 0xff];

/**
 * Three flat frames of different colors and delays, playing three times (loop count 2). Written
 * byte by byte with a clear code before each pair of LZW codes, so the code width never grows and
 * no encoder is needed.
 */
function makeGif(): Buffer {
  const bytes: number[] = [...Buffer.from('GIF89a'), ...u16(WIDTH), ...u16(HEIGHT), 0xf1, 0, 0];
  for (const color of COLORS) bytes.push(...color);
  bytes.push(255, 255, 255);
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, ...u16(2), 0);
  COLORS.forEach((_, n) => {
    bytes.push(0x21, 0xf9, 4, 0x04, ...u16((DELAYS[n] ?? 100) / 10), 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0, ...u16(WIDTH), ...u16(HEIGHT), 0, 2);
    const codes: number[] = [];
    for (let i = 0; i < WIDTH * HEIGHT; i += 2) codes.push(4, n, n);
    codes.push(5);
    const data: number[] = [];
    let datum = 0;
    let bits = 0;
    for (const code of codes) {
      datum |= code << bits;
      bits += 3;
      while (bits >= 8) {
        data.push(datum & 0xff);
        datum >>>= 8;
        bits -= 8;
      }
    }
    if (bits > 0) data.push(datum & 0xff);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      bytes.push(part.length, ...part);
    }
    bytes.push(0);
  });
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

/** Pixels that differ clearly from the frame's own flat color: where text was drawn. */
function changedPixels(rgba: Uint8ClampedArray, color: readonly number[]): number {
  let count = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    const far =
      Math.abs((rgba[p] ?? 0) - (color[0] ?? 0)) +
      Math.abs((rgba[p + 1] ?? 0) - (color[1] ?? 0)) +
      Math.abs((rgba[p + 2] ?? 0) - (color[2] ?? 0));
    if (far > 60) count += 1;
  }
  return count;
}

/** Pixels in the rows `fromRow` to `toRow` (excluded) whose channels all pass `test`. */
function countWhere(
  rgba: Uint8ClampedArray,
  fromRow: number,
  toRow: number,
  test: (r: number, g: number, b: number) => boolean,
): number {
  let count = 0;
  for (let p = fromRow * WIDTH * 4; p < toRow * WIDTH * 4; p += 4) {
    if (test(rgba[p] ?? 0, rgba[p + 1] ?? 0, rgba[p + 2] ?? 0)) count += 1;
  }
  return count;
}

test('adds text to a range of frames and keeps frames, delays and loops', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/add-text-to-gif');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'flags.gif', mimeType: 'image/gif', buffer: makeGif() });
  await expect(page.getByText('120 × 80 px, 3 frames')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('img', { name: /Frame 1 with the text/ })).toBeVisible();

  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Hi there');
  await page.getByText('A range', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'A range' })).toBeChecked();
  await page.getByLabel('From frame').fill('2');
  await page.getByLabel('From frame').blur();
  await expect(page.getByText('Text on frames 2 to 3 of 3.')).toBeVisible();

  await page.getByRole('button', { name: 'Add text and save GIF' }).click();
  await expect(page.getByText(/GIF ready: 3 frames/)).toBeVisible({ timeout: 60_000 });
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download GIF' }).click(),
  );
  expect(file.name).toBe('flags-text.gif');

  const gif = readGif(new Uint8Array(file.bytes));
  expect(gif.frames).toHaveLength(3);
  expect(gif.frames.map((frame) => frame.delayMs)).toEqual(DELAYS);
  expect(gif.plays).toBe(3);
  const frames = [...composeGif(gif)];
  expect(changedPixels(frames[0]?.rgba ?? new Uint8ClampedArray(), COLORS[0])).toBe(0);
  expect(changedPixels(frames[1]?.rgba ?? new Uint8ClampedArray(), COLORS[1])).toBeGreaterThan(30);
  expect(changedPixels(frames[2]?.rgba ?? new Uint8ClampedArray(), COLORS[2])).toBeGreaterThan(30);
  // Away from the caption (the top half) every frame keeps its own color; under it, the default
  // white fill and black outline were drawn by this browser and laid over the frame.
  for (const [n, frame] of frames.entries()) {
    const top = frame.rgba.slice(0, (HEIGHT / 2) * WIDTH * 4);
    expect(changedPixels(top, COLORS[n] ?? [0, 0, 0])).toBe(0);
    const white = countWhere(frame.rgba, HEIGHT / 2, HEIGHT, (r, g, b) => Math.min(r, g, b) > 220);
    const black = countWhere(frame.rgba, HEIGHT / 2, HEIGHT, (r, g, b) => Math.max(r, g, b) < 30);
    expect(white > 20 && black > 20).toBe(n > 0);
  }
  watch.assertClean();
});

test('opens the sample and says in words when a file is not a GIF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/add-text-to-gif');
  await page.getByRole('button', { name: 'Try a sample GIF' }).click();
  await expect(page.getByText('200 × 120 px, 12 frames')).toBeVisible({ timeout: 20_000 });
  const make = page.getByRole('button', { name: 'Add text and save GIF' });
  await expect(make).toBeEnabled();
  await page.getByLabel('Position', { exact: true }).selectOption({ label: 'Middle left' });
  await page.getByLabel('Nudge across', { exact: true }).fill('-50');
  await expect(page.getByText(/wholly off the picture/)).toBeVisible();
  await expect(make).toBeDisabled();
  await page.getByLabel('Nudge across', { exact: true }).fill('0');
  await expect(page.getByText(/wholly off the picture/)).toHaveCount(0);
  await expect(make).toBeEnabled();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('   ');
  await expect(page.getByText(/Nothing is made until there is text/)).toBeVisible();
  await expect(make).toBeDisabled();

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'fake.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('this is not a gif at all'),
    });
  await expect(page.getByText('This file is not a GIF image.')).toBeVisible({ timeout: 20_000 });
  watch.assertClean();
});
