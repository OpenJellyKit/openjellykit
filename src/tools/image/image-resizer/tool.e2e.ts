import {
  activate,
  boxFilterError,
  canEncode,
  decodedRed,
  expect,
  makeNoisePng,
  makePng,
  makeWebp,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';
import type { Page } from '@playwright/test';

/** The RGBA value of one pixel of a PNG, decoded by the browser under test. */
async function pixel(page: Page, png: Buffer, x: number, y: number): Promise<number[]> {
  return page.evaluate(
    async ({ base64, x, y }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.drawImage(bitmap, 0, 0);
      return Array.from(context.getImageData(x, y, 1, 1).data);
    },
    { base64: png.toString('base64'), x, y },
  );
}

async function resize(page: Page, fit: 'Fill and crop' | 'Pad'): Promise<Buffer> {
  await openTool(page, 'image/image-resizer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: makePng(80, 40) });
  await expect(page.getByText('80 × 40 px')).toBeVisible();
  await page.getByText('Exact size', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Width' }).fill('60');
  await page.getByRole('textbox', { name: 'Height' }).fill('60');
  await page.getByText(fit, { exact: true }).click();
  await page.getByRole('button', { name: 'Resize images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wide-60x60.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 60, height: 60 });
  return file.bytes;
}

test('a large reduction averages every pixel, in every browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-resizer');
  // Independent noise: a reduction that reads only some source pixels (one 6x draw in Firefox
  // reads 2 x 2 of every 6 x 6) strays about 35 levels from the true average; an even one, 10.
  const { png, grey } = makeNoisePng(1800, 1800, 7);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('1800 × 1800 px')).toBeVisible();
  await page.getByRole('textbox', { name: 'Width' }).fill('300');
  await page.getByRole('textbox', { name: 'Height' }).fill('300');
  await page.getByRole('button', { name: 'Resize images' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save noise-300x300.png', exact: true }).click(),
  );
  const out = await decodedRed(page, saved.bytes);
  expect(out).toMatchObject({ width: 300, height: 300 });
  expect(boxFilterError(grey, 1800, out)).toBeLessThan(15);
  watch.assertClean();
});

test('“Same as original” saves a WebP in a format this browser writes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-resizer');
  const webp = await canEncode(page, 'image/webp');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'opaque.webp', mimeType: 'image/webp', buffer: makeWebp(400, 300) },
    { name: 'clear.webp', mimeType: 'image/webp', buffer: makeWebp(400, 300, { alpha: 0 }) },
  ]);
  await expect(page.getByText('400 × 300 px')).toHaveCount(2);
  await expect(page.getByRole('option', { name: 'WebP' })).toHaveCount(webp ? 1 : 0);
  await expect(
    page.getByText(
      'With “Same as original”, WebP pictures are saved as JPEG here, or as PNG where they have transparency.',
    ),
  ).toHaveCount(webp ? 0 : 1);
  await page.getByRole('textbox', { name: 'Width' }).fill('200');
  await page.getByRole('textbox', { name: 'Height' }).fill('200');
  await activate(page.getByRole('button', { name: 'Resize images' }));
  await expect(page.getByText('2 files done', { exact: true })).toBeVisible();

  const opaque = await savedFile(page, () =>
    activate(page.getByRole('button', { name: /^Save opaque-200x150\.\w+$/ })),
  );
  const clear = await savedFile(page, () =>
    activate(page.getByRole('button', { name: /^Save clear-200x150\.\w+$/ })),
  );
  if (webp) {
    expect([opaque.name, clear.name]).toEqual(['opaque-200x150.webp', 'clear-200x150.webp']);
  } else {
    // Opaque becomes JPEG; transparency is kept as PNG.
    expect(opaque.name).toBe('opaque-200x150.jpg');
    expect(opaque.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
    expect(clear.name).toBe('clear-200x150.png');
    expect(clear.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  }
  watch.assertClean();
});

test('pads a wide picture to an exact square with white borders', async ({ page }) => {
  const watch = watchPage(page);
  const png = await resize(page, 'Pad');
  // 80 × 40 fits as 60 × 30, centred: rows 0 to 14 and 45 to 59 are border.
  expect(await pixel(page, png, 0, 0)).toEqual([255, 255, 255, 255]);
  expect(await pixel(page, png, 59, 59)).toEqual([255, 255, 255, 255]);
  const middle = await pixel(page, png, 30, 30);
  expect(middle[2]).toBeLessThan(200);
  watch.assertClean();
});

test('fills an exact square by cropping the sides, with no border', async ({ page }) => {
  const watch = watchPage(page);
  const png = await resize(page, 'Fill and crop');
  for (const [x, y] of [
    [0, 0],
    [59, 59],
  ] as const) {
    const [, , blue, alpha] = await pixel(page, png, x, y);
    expect(blue).toBeLessThan(200);
    expect(alpha).toBe(255);
  }
  watch.assertClean();
});
