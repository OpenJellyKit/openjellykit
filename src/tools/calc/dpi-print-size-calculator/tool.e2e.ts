import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('fills the pixel size from a dropped image', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/dpi-print-size-calculator');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: makePng(1800, 1200),
  });
  await expect(page.getByText('Using photo.png: 1,800 × 1,200 pixels.')).toBeVisible();
  await expect(page.getByLabel('Image width')).toHaveValue('1800');
  await expect(page.getByText('6 × 4 in').first()).toBeVisible();
  watch.assertClean();
});
