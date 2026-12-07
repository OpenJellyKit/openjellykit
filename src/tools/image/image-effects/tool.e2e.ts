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

test('opens the invert colours page on its effect and saves the negative', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/invert-colors');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByRole('region', { name: 'Preview' })).toContainText('400 × 300 px');
  await expect(page.getByLabel('Effect', { exact: true })).toHaveValue('invert');
  // The test picture has red 192, green 43 and blue 140 at this point; the negative is 255 minus each.
  await expect.poll(() => canvasPixel(page, 300, 50)).toEqual([63, 212, 115, 255]);
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(saved.name).toBe('image-inverted.png');
  expect(pngSize(saved.bytes)).toEqual({ width: 400, height: 300 });
  watch.assertClean();
});

test('shows only the controls of the chosen effect', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/threshold-image');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'scan.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByLabel('Effect', { exact: true })).toHaveValue('threshold');
  await expect(page.getByLabel('Brightness cutoff', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Dithering', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Radius', { exact: true })).toHaveCount(0);
  // Every pixel is pure black or pure white: here the picture is bright enough to be white.
  await expect.poll(() => canvasPixel(page, 300, 250)).toEqual([255, 255, 255, 255]);
  await expect.poll(() => canvasPixel(page, 20, 20)).toEqual([0, 0, 0, 255]);

  await page.getByText('Automatic', { exact: true }).click();
  await expect(page.getByLabel('Brightness cutoff', { exact: true })).toHaveCount(0);

  await page.getByLabel('Effect', { exact: true }).selectOption('sharpen');
  await expect(page.getByLabel('Radius', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Dithering', { exact: true })).toHaveCount(0);
  watch.assertClean();
});

test('draws a pencil sketch of a large picture in the background', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/photo-to-sketch');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: makePng(1400, 1000) });
  await expect(page.getByLabel('Effect', { exact: true })).toHaveValue('sketch');
  await expect(page.getByLabel('Pencil width', { exact: true })).toBeVisible();
  // A smooth gradient has no edges to draw, so the sketch is paper: opaque, gray and near white.
  await expect.poll(async () => (await canvasPixel(page, 700, 500))?.[3]).toBe(255);
  const [r, g, b] = (await canvasPixel(page, 700, 500)) ?? [];
  expect(r).toBe(g);
  expect(g).toBe(b);
  expect(r).toBeGreaterThan(230);
  watch.assertClean();
});
