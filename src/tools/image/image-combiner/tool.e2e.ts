import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('combines two images into a two-column grid', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-combiner');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: makePng(60, 20) },
    { name: 'b.png', mimeType: 'image/png', buffer: makePng(40, 30) },
  ]);
  await expect(page.getByText('40 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Combine images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download combined-grid.png' }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 120, height: 30 });
  watch.assertClean();
});
