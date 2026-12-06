import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('starts with five colors exported as CSS variables', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/palette-from-image');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 64) });
  await expect(page.getByText(/Found 5 colors/)).toBeVisible();
  await expect(page.locator('pre code')).toContainText('--palette-5: #');
  await expect(page.locator('pre code')).not.toContainText('--palette-6');
  watch.assertClean();
});
