import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('dithers a picture to a PNG of the same size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-dithering');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 48) });
  await expect(page.getByText('64 × 48 px')).toBeVisible();
  await page.getByRole('button', { name: 'Dither images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-dithered.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 64, height: 48 });
  watch.assertClean();
});

test('names a mistyped custom colour', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-dithering');
  await page.getByRole('combobox', { name: 'Palette' }).selectOption('custom');
  await page.getByRole('textbox', { name: 'Colours' }).fill('#000 blue');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(8, 8) });
  await page.getByRole('button', { name: 'Dither images' }).click();
  await expect(page.getByText('“blue” is not a colour', { exact: false }).first()).toBeVisible();
  watch.assertClean();
});
