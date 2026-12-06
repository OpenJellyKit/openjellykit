import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

const png = { name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 40) };

test('draws a PNG halftone at the size of the original', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/halftone-effect');
  await page.locator('input[type="file"]').setInputFiles(png);
  await expect(page.getByText('64 × 40 px')).toBeVisible();
  await page.getByRole('button', { name: 'Make halftones' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-halftone.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 64, height: 40 });
  watch.assertClean();
});

test('writes an SVG halftone', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/halftone-effect');
  await page.getByText('SVG', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'SVG' })).toBeChecked();
  await page.locator('input[type="file"]').setInputFiles(png);
  await page.getByRole('button', { name: 'Make halftones' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-halftone.svg', exact: true }).click(),
  );
  const text = new TextDecoder().decode(file.bytes);
  expect(text.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40"')).toBe(
    true,
  );
  watch.assertClean();
});
