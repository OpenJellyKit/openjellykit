import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('frames a photo with a wide bottom edge and a caption, and saves it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/polaroid-frame-maker');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(200, 100) });
  await expect(page.getByText('200 × 100 px').first()).toBeVisible();

  await page.getByLabel('Caption', { exact: true }).fill('Été au lac 🌊');
  const preview = page.getByRole('img', { name: /captioned “Été au lac 🌊”/ });
  await expect(preview).toBeVisible();
  await page.getByLabel('Shadow', { exact: true }).click();

  // A 100 × 100 square crop: 6 px border on three sides, 30 px at the bottom.
  await expect(page.getByText('112 × 136 px')).toBeVisible();
  await expect
    .poll(() =>
      preview.evaluate((canvas) =>
        Array.from(
          (canvas as HTMLCanvasElement).getContext('2d')?.getImageData(2, 2, 1, 1).data ?? [],
        ),
      ),
    )
    .toEqual([251, 250, 245, 255]);

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save instant-photo\.png/ }).click(),
  );
  expect(pngSize(saved.bytes)).toEqual({ width: 112, height: 136 });
  watch.assertClean();
});

test('a tilted card and its shadow fit inside the picture, nothing cut off', async ({ page }) => {
  await openTool(page, 'image/polaroid-frame-maker');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(200, 200) });
  await expect(page.getByText('200 × 200 px').first()).toBeVisible();
  await page.getByLabel('Tilt', { exact: true }).fill('10');
  const preview = page.getByRole('img', { name: /instant-film style frame/ });
  // The outermost ring of pixels: the shadow has faded out before it, and the card is inside.
  await expect
    .poll(() =>
      preview.evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        const { width, height } = canvas;
        const data = canvas.getContext('2d')?.getImageData(0, 0, width, height).data;
        if (!data || width < 280) return 999;
        let most = 0;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            if (x > 0 && y > 0 && x < width - 1 && y < height - 1) continue;
            most = Math.max(most, data[(y * width + x) * 4 + 3]!);
          }
        }
        // And the card's centre is the frame color, fully opaque.
        const centre = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
        return data[centre + 3] === 255 ? most : 998;
      }),
    )
    .toBeLessThanOrEqual(3);
});
