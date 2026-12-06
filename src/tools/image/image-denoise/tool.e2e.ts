import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('filters a PNG and keeps it a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-denoise');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(50, 40) });
  await expect(page.getByText('50 × 40 px')).toBeVisible();
  await page.getByRole('radio', { name: 'Bilateral' }).check({ force: true });
  await page.getByRole('button', { name: 'Reduce noise' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-denoised.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 50, height: 40 });
  watch.assertClean();
});
