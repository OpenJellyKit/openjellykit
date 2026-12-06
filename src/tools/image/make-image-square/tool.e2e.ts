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

const WHITE = [255, 255, 255, 255];

test('opens padding to a white square and pads a wide picture whole', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/make-image-square');
  await expect(page.getByLabel('Pad to ratio')).toHaveValue('1:1');
  await expect(page.getByLabel('Crop to ratio')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Padding out' })).toBeChecked();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: makePng(90, 40) });
  await expect(page.getByText('90 × 40 px')).toBeVisible();
  await page.getByRole('button', { name: 'Transform images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save wide-transformed.png', exact: true }).click(),
  );
  // 90 × 40 grows to 90 × 90: 25 white rows above and below, every picture column kept.
  expect(pngSize(file.bytes)).toEqual({ width: 90, height: 90 });
  expect(await pixel(page, file.bytes, 0, 0)).toEqual(WHITE);
  expect(await pixel(page, file.bytes, 89, 89)).toEqual(WHITE);
  expect(await pixel(page, file.bytes, 45, 24)).toEqual(WHITE);
  for (const [x, y] of [
    [0, 25],
    [89, 64],
  ] as const) {
    expect((await pixel(page, file.bytes, x, y))[2]).toBeLessThan(200);
  }
  watch.assertClean();
});
