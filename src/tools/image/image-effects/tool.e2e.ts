import type { Page } from '@playwright/test';
import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

/** Red, green, blue, alpha of one pixel of the preview canvas. */
function canvasPixel(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector('canvas');
      const context = canvas?.getContext('2d');
      return context ? Array.from(context.getImageData(px!, py!, 1, 1).data) : null;
    },
    [x, y],
  );
}

test('turns a small picture black and white on the page', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-effects');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('400 × 300 px');

  await page.getByLabel('Effect', { exact: true }).selectOption('grayscale');
  await expect
    .poll(async () => {
      const [r, g, b] = (await canvasPixel(page, 300, 50)) ?? [];
      return r === g && g === b && r !== undefined;
    })
    .toBe(true);
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(saved.name).toBe('image-black-and-white.png');
  expect(pngSize(saved.bytes)).toEqual({ width: 400, height: 300 });
  watch.assertClean();
});

test('processes a large picture in the background and opens presets on their effect', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/edge-detection');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: makePng(1400, 1000) });
  await expect(page.getByLabel('Effect', { exact: true })).toHaveValue('edges');
  // The test picture is a smooth gradient, so its edges are faint: dark but painted (opaque).
  await expect.poll(async () => (await canvasPixel(page, 700, 500))?.[3]).toBe(255);
  const [r, g, b] = (await canvasPixel(page, 700, 500)) ?? [];
  expect(r).toBe(g);
  expect(g).toBe(b);
  expect(r).toBeLessThan(40);
  watch.assertClean();
});
