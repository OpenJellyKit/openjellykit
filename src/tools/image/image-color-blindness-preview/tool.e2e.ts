import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('draws five labelled views and downloads the sheet', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-color-blindness-preview');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: makePng(200, 100) });
  const preview = page.getByRole('img', { name: /Protanopia \(red-blind\)/ });
  await expect(preview).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  // Five 200 × 100 views, two to a row, with 40 px label bands and 12 px gaps.
  expect(pngSize(file.bytes)).toEqual({ width: 412, height: 3 * 140 + 24 });
  watch.assertClean();
});
