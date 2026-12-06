import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('stacks screenshots at the narrowest width', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/stitch-screenshots-vertical');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'top.png', mimeType: 'image/png', buffer: makePng(30, 40) },
    { name: 'bottom.png', mimeType: 'image/png', buffer: makePng(60, 20) },
  ]);
  await expect(page.getByText('60 × 20 px')).toBeVisible();
  await page.getByRole('button', { name: 'Combine images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download combined-top-to-bottom.png' }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 30, height: 50 });
  watch.assertClean();
});
