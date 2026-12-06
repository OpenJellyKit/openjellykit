import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('makes a square PNG collage of two photos', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/photo-collage-maker');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: makePng(60, 40) },
    { name: 'b.png', mimeType: 'image/png', buffer: makePng(40, 60) },
  ]);
  await expect(page.getByText('40 × 60 px')).toBeVisible();
  await page.getByRole('radio', { name: 'PNG' }).check({ force: true });
  const width = page.getByRole('textbox', { name: 'Width', exact: true });
  await width.fill('400');
  await width.blur();
  await page.getByRole('button', { name: 'Make collage' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download collage-grid.png' }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 400, height: 400 });
  watch.assertClean();
});
