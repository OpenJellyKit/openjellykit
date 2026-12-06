import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('adds the border and space around the photo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-border-frame');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 200) });
  const preview = page.getByRole('region', { name: 'Preview' });
  // Shorter side 200: 1% = 2 px. Border 3% = 6, space 6% = 12 → +36 each way.
  await expect(preview).toContainText('436 × 236 px');

  await page.getByRole('slider', { name: 'Space around' }).fill('0');
  await expect(preview).toContainText('412 × 212 px');
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('image-framed.png');
  expect(pngSize(file.bytes)).toEqual({ width: 412, height: 212 });
  watch.assertClean();
});
