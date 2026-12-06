import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('finds the colors of a picture and exports them as CSS', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/dominant-color-extractor');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'gradient.png', mimeType: 'image/png', buffer: makePng(80, 40) });
  await expect(page.getByText(/Found 6 colors in 3,200 sampled pixels/)).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /rgb\(/ })).toHaveCount(6);
  await page.getByLabel('Export as').selectOption('css');
  await expect(page.locator('pre code')).toContainText(':root {');
  await expect(page.locator('pre code')).toContainText('--palette-1: #');
  watch.assertClean();
});

test('ignores transparent pixels', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/dominant-color-extractor');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'half.png',
      mimeType: 'image/png',
      buffer: makePng(80, 40, { alpha: true }),
    });
  await expect(page.getByText(/in 1,600 sampled pixels/)).toBeVisible();
  watch.assertClean();
});
