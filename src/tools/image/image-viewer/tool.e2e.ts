import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('opens several images and steps through them with the keyboard', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-viewer');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([
      { name: 'b10.png', mimeType: 'image/png', buffer: makePng(30, 10) },
      { name: 'b2.png', mimeType: 'image/png', buffer: makePng(10, 30) },
    ]);
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'The image b2.png' })).toBeVisible();
  await page.getByRole('group', { name: 'Image viewer' }).press('ArrowRight');
  await expect(page.getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'The image b10.png' })).toBeVisible();
  await page.getByRole('group', { name: 'Image viewer' }).press('r');
  await expect(page.getByRole('img', { name: 'The image b10.png' })).toHaveAttribute('width', '10');
  watch.assertClean();
});
