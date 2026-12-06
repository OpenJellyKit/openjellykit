import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';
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

test('turns, crops to a square and pads a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-image-transform');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: makePng(80, 40) });
  await expect(page.getByText('80 × 40 px')).toBeVisible();
  await page.getByText('90° right', { exact: true }).click();
  await page.getByLabel('Crop to ratio').selectOption('1:1');
  await page.getByRole('textbox', { name: 'Padding' }).fill('5');
  await page.getByRole('button', { name: 'Transform images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wide-transformed.png', exact: true }).click(),
  );
  // 80 × 40 turned is 40 × 80, cropped to 40 × 40, padded by 5 on each side.
  expect(pngSize(file.bytes)).toEqual({ width: 50, height: 50 });
  watch.assertClean();
});

test('pads a wide PNG out to a square without cropping', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-image-transform');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: makePng(80, 40) });
  await expect(page.getByText('80 × 40 px')).toBeVisible();
  await page.getByLabel('Crop to ratio').selectOption('1:1');
  await page.getByText('Padding out', { exact: true }).click();
  // The control now says what it does: it pads, it does not crop.
  await expect(page.getByLabel('Pad to ratio')).toHaveValue('1:1');
  await expect(page.getByLabel('Crop to ratio')).toHaveCount(0);
  await page.getByRole('button', { name: 'Transform images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wide-transformed.png', exact: true }).click(),
  );
  // 80 × 40 extended to 80 × 80: 20 rows of white above and below, the picture whole between.
  expect(pngSize(file.bytes)).toEqual({ width: 80, height: 80 });
  expect(await pixel(page, file.bytes, 0, 0)).toEqual([255, 255, 255, 255]);
  expect(await pixel(page, file.bytes, 79, 79)).toEqual([255, 255, 255, 255]);
  expect((await pixel(page, file.bytes, 0, 20))[2]).toBeLessThan(200);
  expect((await pixel(page, file.bytes, 79, 59))[2]).toBeLessThan(200);
  watch.assertClean();
});
