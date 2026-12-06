import { expect, openTool, savedFile, test } from '@e2e/support';

/**
 * A 2 × 2 GIF of three solid frames (red, green, blue) with delays of 100, 200 and 300 ms that
 * loops forever. Each frame is four literal LZW codes after a clear code, so no encoder is needed.
 */
function makeGif(): Buffer {
  const bytes: number[] = [...Buffer.from('GIF89a'), 2, 0, 2, 0, 0xf1, 0, 0];
  bytes.push(255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0);
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  const frame = (index: number, delayCs: number) => {
    bytes.push(0x21, 0xf9, 4, 0x04, delayCs, 0, 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2);
    const codes = [4, index, index, 4, index, index, 5];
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
  frame(0, 10);
  frame(1, 20);
  frame(2, 30);
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

/** Every frame delay in a GIF, in hundredths of a second, read from its control extensions. */
function delays(gif: Uint8Array): number[] {
  const found: number[] = [];
  for (let at = 0; at + 5 < gif.length; at += 1) {
    if (gif[at] === 0x21 && gif[at + 1] === 0xf9 && gif[at + 2] === 4) {
      found.push((gif[at + 4] ?? 0) | ((gif[at + 5] ?? 0) << 8));
    }
  }
  return found;
}

test('doubles the speed by rewriting only the delays', async ({ page }) => {
  await openTool(page, 'image/gif-speed-changer');
  const original = makeGif();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'dots.gif', mimeType: 'image/gif', buffer: original });
  await expect(page.getByText('3 frames, 2 × 2 px, loops forever')).toBeVisible();
  await expect(page.getByText('One play will last 0.3 s, about 10 frames a second.')).toBeVisible();
  await page.getByRole('button', { name: 'Make the GIF' }).click();
  await expect(page.getByText(/Your GIF is ready/)).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download GIF' }).click(),
  );
  expect(file.name).toBe('dots-200pct.gif');
  expect(delays(file.bytes)).toEqual([5, 10, 15]);
  expect(file.bytes.length).toBe(original.length);
});

test('reverses the frames', async ({ page }) => {
  await openTool(page, 'image/gif-speed-changer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'dots.gif', mimeType: 'image/gif', buffer: makeGif() });
  await page.getByRole('radio', { name: 'Reversed' }).check({ force: true });
  await expect(page.getByText(/Reordering needs every frame/)).toBeVisible();
  await page.getByRole('button', { name: 'Make the GIF' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download GIF' }).click(),
  );
  expect(file.name).toBe('dots-reverse-200pct.gif');
  expect(delays(file.bytes)).toEqual([15, 10, 5]);
});

test('refuses a GIF with a single frame in words', async ({ page }) => {
  await openTool(page, 'image/gif-speed-changer');
  const one = makeGif();
  // Cut before the second frame's control extension and close the file properly.
  const end = one.indexOf(Buffer.from([0x21, 0xf9]), 50);
  const single = Buffer.concat([one.subarray(0, end), Buffer.from([0x3b])]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'still.gif', mimeType: 'image/gif', buffer: single });
  await expect(page.getByText(/single frame/)).toBeVisible();
});
