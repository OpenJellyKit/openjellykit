import { expect, makePng, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

test('cuts an image into three numbered tiles', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-splitter');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'pano.png', mimeType: 'image/png', buffer: makePng(90, 30) });
  await expect(page.getByText('90 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Split image' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /Save all as ZIP/ }).click(),
  );
  expect(Object.keys(unzip(file.bytes)).sort()).toEqual([
    'pano-01.png',
    'pano-02.png',
    'pano-03.png',
  ]);
  watch.assertClean();
});
