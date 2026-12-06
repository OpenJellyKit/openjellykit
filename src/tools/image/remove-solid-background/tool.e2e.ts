import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('makes the background transparent and saves a PNG of the same size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/remove-solid-background');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(40, 30) });
  await expect(page.getByText('40 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Remove background' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo-transparent.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 40, height: 30 });
  // Colour type 6 is RGBA: the saved file carries transparency.
  expect(file.bytes[25]).toBe(6);
  watch.assertClean();
});
