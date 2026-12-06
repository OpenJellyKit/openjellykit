import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

/**
 * A 3 × 2 GIF of three frames: red, then a blue pixel drawn over it, then a green one. Written
 * with literal LZW codes only, a clear code before each pair, so it needs no encoder.
 */
function makeGif(): Buffer {
  const bytes: number[] = [...Buffer.from('GIF89a'), 3, 0, 2, 0, 0xf1, 0, 0];
  bytes.push(255, 0, 0, 0, 0, 255, 0, 255, 0, 255, 255, 255);
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  const frame = (
    x: number,
    y: number,
    w: number,
    h: number,
    indices: number[],
    delayCs: number,
  ) => {
    bytes.push(0x21, 0xf9, 4, 0x04, delayCs, 0, 0, 0);
    bytes.push(0x2c, x, 0, y, 0, w, 0, h, 0, 0, 2);
    const codes: number[] = [];
    for (let i = 0; i < indices.length; i += 2) codes.push(4, ...indices.slice(i, i + 2));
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
    bytes.push(data.length, ...data, 0);
  };
  frame(0, 0, 3, 2, [0, 0, 0, 0, 0, 0], 10);
  frame(1, 0, 1, 1, [1], 20);
  frame(2, 1, 1, 1, [2], 30);
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

test('splits a GIF into whole-picture PNGs with a timing list', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/gif-frame-extractor');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'dots.gif', mimeType: 'image/gif', buffer: makeGif() });
  await expect(page.getByText('3 frames, 0.6 s, loops forever')).toBeVisible();
  await page.getByRole('button', { name: 'Extract frames' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /Save all as ZIP/ }).click(),
  );
  const entries = unzip(file.bytes);
  const names = Object.keys(entries).sort();
  expect(names).toEqual([
    'dots/frame-001-100ms.png',
    'dots/frame-002-200ms.png',
    'dots/frame-003-300ms.png',
    'dots/frames.csv',
  ]);
  expect(entries['dots/frames.csv']?.split('\n')[2]).toBe('2,200,200,1,0,1,1,1,no');
  watch.assertClean();
});
