import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('draws an image as text, then as coloured HTML', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-to-ascii');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(40, 30) });
  // 40 pixels across caps the width at 40 characters; 30 / 40 × 40 / 2 = 15 lines.
  await expect(page.getByText('40 × 15 characters').first()).toBeVisible();
  await expect(page.getByText(/[@%#*+=:.-]{5,}/).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Shading blocks' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Coloured HTML' })).toBeChecked();
  await expect(page.getByText(/<span style="color:#[0-9a-f]{3}">/).first()).toBeVisible();
  watch.assertClean();
});
