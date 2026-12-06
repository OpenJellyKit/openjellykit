import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('measures several images, then clears them', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-dimensions');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: makePng(1920, 1080) },
    { name: 'square.png', mimeType: 'image/png', buffer: makePng(50, 50) },
  ]);
  await expect(page.getByText('Measured 2 images')).toBeVisible();
  const table = page.getByRole('table');
  await expect(table).toContainText('1,920 px');
  await expect(table).toContainText('16:9');
  await expect(table).toContainText('1:1');

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('No images yet')).toBeVisible();
  watch.assertClean();
});
