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

const brightness = (rgba: number[] | null) => (rgba ?? []).slice(0, 3).reduce((a, b) => a + b, 0);

test('opens on the vignette; darken and lighten move the corners, not the centre', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/vignette-effect');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByRole('region', { name: 'Preview' })).toContainText('400 × 300 px');
  await expect(page.getByLabel('Effect', { exact: true })).toHaveValue('vignette');

  await expect.poll(async () => (await canvasPixel(page, 0, 0))?.[3]).toBe(255);
  const darkCorner = brightness(await canvasPixel(page, 0, 0));
  const centre = brightness(await canvasPixel(page, 200, 150));

  await page.getByText('Lighten', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Lighten' })).toBeChecked();
  await expect
    .poll(async () => brightness(await canvasPixel(page, 0, 0)))
    .toBeGreaterThan(darkCorner);
  expect(brightness(await canvasPixel(page, 200, 150))).toBe(centre);

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(saved.name).toBe('image-vignette.png');
  expect(pngSize(saved.bytes)).toEqual({ width: 400, height: 300 });
  watch.assertClean();
});
