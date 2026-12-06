import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** LZW data for 3-bit codes with a clear code before every pixel: valid, if not small. */
function lzw(indices: number[]): number[] {
  const codes = indices.flatMap((index) => [4, index]).concat(5);
  const bytes: number[] = [];
  let bits = 0;
  let filled = 0;
  for (const code of codes) {
    bits |= code << filled;
    filled += 3;
    while (filled >= 8) {
      bytes.push(bits & 255);
      bits >>= 8;
      filled -= 8;
    }
  }
  if (filled > 0) bytes.push(bits & 255);
  return [2, bytes.length, ...bytes, 0];
}

/**
 * An animated 8 × 8 GIF: the first frame is red on the left and see-through on the right, the
 * second is blue all over. Palette: red, blue, black, white.
 */
function animatedGif(): Buffer {
  const frame = (pixels: number[], control: number[]) => [
    ...[0x21, 0xf9, 0x04, ...control, 0x00],
    ...[0x2c, 0, 0, 0, 0, 8, 0, 8, 0, 0],
    ...lzw(pixels),
  ];
  const first = Array.from({ length: 64 }, (_, p) => (p % 8 < 4 ? 0 : 3));
  const second = Array.from({ length: 64 }, () => 1);
  return Buffer.from([
    ...Buffer.from('GIF89a', 'ascii'),
    ...[8, 0, 8, 0, 0xf1, 0, 0],
    ...[255, 0, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255],
    ...[0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'ascii'), 3, 1, 0, 0, 0],
    ...frame(first, [0x05, 10, 0, 3]),
    ...frame(second, [0x04, 10, 0, 0]),
    0x3b,
  ]);
}

test('saves the first frame of an animated GIF as a JPG on white', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/gif-to-jpg');
  await expect(page.getByLabel('Save as')).toHaveValue('jpeg');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'wave.gif',
    mimeType: 'image/gif',
    buffer: animatedGif(),
  });
  await expect(
    page.getByText('Animated GIF, 8 × 8 px: only the first frame is kept'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wave.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  const [left, right] = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    );
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.drawImage(bitmap, 0, 0);
    const at = (x: number) => Array.from(context.getImageData(x, 4, 1, 1).data.slice(0, 3));
    return [at(1), at(6)];
  }, Array.from(jpg.bytes));
  // Left: the first frame's red. Right: the white background, not the second frame's blue.
  expect(left?.[0]).toBeGreaterThan(200);
  expect(left?.[2]).toBeLessThan(80);
  expect(right?.every((channel) => channel > 200)).toBe(true);
  watch.assertClean();
});

test('fills see-through areas with the background colour chosen', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/gif-to-jpg');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'wave.gif',
    mimeType: 'image/gif',
    buffer: animatedGif(),
  });
  const hex = page.getByRole('textbox', { name: 'Background' }).last();
  await hex.fill('#1e90ff');
  await hex.press('Enter');
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wave.jpg', exact: true }).click(),
  );
  const right = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    );
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.drawImage(bitmap, 0, 0);
    return Array.from(context.getImageData(6, 4, 1, 1).data.slice(0, 3));
  }, Array.from(jpg.bytes));
  // #1e90ff is (30, 144, 255); JPEG may move each channel a little.
  [30, 144, 255].forEach((channel, i) =>
    expect(Math.abs((right[i] ?? 0) - channel)).toBeLessThan(24),
  );
  watch.assertClean();
});
