import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('mirrors a PNG and keeps its format and size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-flipper');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(60, 20) });
  await expect(page.getByText('60 × 20 px')).toBeVisible();
  await page.getByRole('button', { name: 'Flip images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo-mirrored.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 60, height: 20 });
  watch.assertClean();
});
