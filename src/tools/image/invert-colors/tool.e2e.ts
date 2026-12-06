import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('inverts a PNG in the worker and keeps its format and size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/invert-colors');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(48, 30) });
  await expect(page.getByText('48 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Invert images' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo-inverted.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 48, height: 30 });
  watch.assertClean();
});
