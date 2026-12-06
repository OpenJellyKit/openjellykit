import type { Page } from '@playwright/test';
import { composeGif, readGif } from '@/engines/gif-decode';
import { expect, openTool, savedFile, test } from '@e2e/support';

/* GIFs are written here byte by byte (literal LZW codes, a clear code before the table would
 * widen them), so the test needs no encoder, and read back with the site's own decoder. */

function lzw(indices: number[], minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const codes: number[] = [];
  for (let i = 0; i < indices.length; i += clear - 2) {
    codes.push(clear, ...indices.slice(i, i + clear - 2));
  }
  codes.push(clear + 1);
  const out: number[] = [];
  let datum = 0;
  let bits = 0;
  for (const code of codes) {
    datum |= code << bits;
    bits += minCodeSize + 1;
    while (bits >= 8) {
      out.push(datum & 0xff);
      datum >>>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(datum & 0xff);
  const blocks: number[] = [];
  for (let i = 0; i < out.length; i += 255) {
    const part = out.slice(i, i + 255);
    blocks.push(part.length, ...part);
  }
  return [...blocks, 0];
}

const u16 = (value: number) => [value & 0xff, value >> 8];

type Frame = {
  x: number;
  y: number;
  w: number;
  h: number;
  color: (x: number, y: number) => number;
  delayCs: number;
  disposal: number;
};

const SEE = 7;
const PALETTE = [
  [220, 40, 40],
  [40, 80, 220],
  [40, 170, 70],
  [240, 210, 40],
  [245, 245, 245],
  [20, 20, 20],
  [200, 60, 200],
  [0, 0, 0],
];

/** A 40 × 30 animation on a see-through background, with every disposal method, looping twice. */
function makeAnimation(): Buffer {
  const frames: Frame[] = [
    {
      x: 0,
      y: 0,
      w: 40,
      h: 30,
      color: (x, y) => (x >= 5 && x < 15 && y >= 5 && y < 15 ? 0 : y === 25 ? 1 : SEE),
      delayCs: 10,
      disposal: 1,
    },
    { x: 14, y: 8, w: 12, h: 12, color: () => 2, delayCs: 6, disposal: 3 },
    {
      x: 20,
      y: 10,
      w: 10,
      h: 10,
      color: (x, y) => (x > 3 && x < 6 && y > 3 && y < 6 ? SEE : 3),
      delayCs: 8,
      disposal: 2,
    },
    { x: 30, y: 20, w: 8, h: 8, color: () => 4, delayCs: 12, disposal: 1 },
    { x: 0, y: 0, w: 4, h: 4, color: () => 5, delayCs: 5, disposal: 1 },
    { x: 2, y: 20, w: 6, h: 6, color: (x) => (x % 2 ? 6 : SEE), delayCs: 9, disposal: 1 },
  ];
  const bytes = [...Buffer.from('GIF89a'), ...u16(40), ...u16(30), 0xf2, 0, 0];
  for (const color of PALETTE) bytes.push(...color);
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, ...u16(2), 0);
  for (const frame of frames) {
    bytes.push(0x21, 0xf9, 4, (frame.disposal << 2) | 1, ...u16(frame.delayCs), SEE, 0);
    bytes.push(0x2c, ...u16(frame.x), ...u16(frame.y), ...u16(frame.w), ...u16(frame.h), 0, 3);
    const indices: number[] = [];
    for (let y = 0; y < frame.h; y += 1) {
      for (let x = 0; x < frame.w; x += 1) indices.push(frame.color(x, y));
    }
    bytes.push(...lzw(indices, 3));
  }
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

/** One grey pixel, as small as a GIF can be. */
function makeTinyStill(): Buffer {
  return Buffer.from([
    ...Buffer.from('GIF87a'),
    ...u16(1),
    ...u16(1),
    0x80,
    0,
    0,
    ...[128, 128, 128, 0, 0, 0],
    0x2c,
    ...u16(0),
    ...u16(0),
    ...u16(1),
    ...u16(1),
    0,
    2,
    ...lzw([0], 2),
    0x3b,
  ]);
}

function pictures(bytes: Uint8Array) {
  const gif = readGif(bytes);
  return { gif, frames: [...composeGif(gif)].map((frame) => [...frame.rgba]) };
}

function crop(rgba: number[], stride: number, x: number, y: number, w: number, h: number) {
  const out: number[] = [];
  for (let row = y; row < y + h; row += 1) {
    out.push(...rgba.slice((row * stride + x) * 4, (row * stride + x + w) * 4));
  }
  return out;
}

async function open(page: Page, name: string, buffer: Buffer) {
  await page.locator('input[type="file"]').first().setInputFiles({
    name,
    mimeType: 'image/gif',
    buffer,
  });
}

async function makeNewGif(page: Page): Promise<Uint8Array> {
  await page.getByRole('button', { name: 'Make the new GIF' }).click();
  const download = page.getByRole('button', { name: 'Download the new GIF', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  return (await savedFile(page, () => download.click())).bytes;
}

test('rebuilds an animation with the same pictures and timing, smaller, and resizes and drops frames', async ({
  page,
}) => {
  const source = makeAnimation();
  const before = pictures(source);
  await openTool(page, 'image/gif-resizer-optimizer');
  await open(page, 'shapes.gif', source);
  await expect(page.getByText(/40 × 30 pixels, 6 frames, 0\.5 s/)).toBeVisible();

  const same = pictures(await makeNewGif(page));
  await expect(page.getByText(/^The new GIF is [\d.]+% smaller: /)).toBeVisible();
  await expect(page.getByText('40 × 30 → 40 × 30', { exact: true })).toBeVisible();
  expect([same.gif.width, same.gif.height, same.gif.loopCount]).toEqual([40, 30, 2]);
  expect(same.gif.frames.map((frame) => frame.delayMs)).toEqual([100, 60, 80, 120, 50, 90]);
  expect(same.frames).toEqual(before.frames);

  await page.getByLabel('Largest width').fill('20');
  const half = pictures(await makeNewGif(page));
  expect([half.gif.width, half.gif.height, half.gif.loopCount]).toEqual([20, 15, 2]);
  expect(half.gif.frames.map((frame) => frame.delayMs)).toEqual([100, 60, 80, 120, 50, 90]);

  await page.getByLabel('Largest width').fill('0');
  await page.getByLabel('Keep every Nth frame').fill('2');
  const fewer = pictures(await makeNewGif(page));
  expect([fewer.gif.width, fewer.gif.height, fewer.gif.loopCount]).toEqual([40, 30, 2]);
  expect(fewer.gif.frames.map((frame) => frame.delayMs)).toEqual([160, 200, 140]);
  expect(fewer.frames).toEqual([0, 2, 4].map((i) => before.frames[i]));
  await expect(
    page.getByText(/Every 2nd frame was kept, starting with the first: 3 of 6/),
  ).toBeVisible();
});

test('previews a crop and crops every frame exactly', async ({ page }) => {
  const source = makeAnimation();
  const before = pictures(source);
  await openTool(page, 'image/gif-resizer-optimizer');
  await open(page, 'shapes.gif', source);
  await page.getByRole('switch', { name: 'Crop' }).check();
  await expect(page.getByText('30 × 30 pixels, from 5 across and 0 down.')).toBeVisible();
  await expect(page.getByRole('img', { name: /the part the crop keeps outlined/ })).toBeVisible();
  const cropped = pictures(await makeNewGif(page));
  expect([cropped.gif.width, cropped.gif.height]).toEqual([30, 30]);
  expect(cropped.frames).toEqual(before.frames.map((rgba) => crop(rgba, 40, 5, 0, 30, 30)));
});

test('says when the result is not smaller and offers the original first; refuses a file that is not a GIF', async ({
  page,
}) => {
  const tiny = makeTinyStill();
  await openTool(page, 'image/gif-resizer-optimizer');
  await open(page, 'dot.gif', tiny);
  await page.getByRole('button', { name: 'Make the new GIF' }).click();
  await expect(page.getByText(/^The new GIF is not smaller: it is /)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/This GIF has one frame: it is a still picture/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download the new GIF anyway' })).toBeVisible();
  const original = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download the original' }).click(),
  );
  expect([...original.bytes]).toEqual([...tiny]);

  await open(page, 'fake.gif', Buffer.from('hello, not a picture'));
  await expect(page.getByText('This file is not a GIF image.')).toBeVisible();
});
