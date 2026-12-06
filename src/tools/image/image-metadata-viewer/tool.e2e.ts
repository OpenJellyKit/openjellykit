import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('reads a photo and reports one with no metadata plainly', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-metadata-viewer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'plain.png', mimeType: 'image/png', buffer: makePng(8, 8) });
  await expect(page.getByText('This file holds no readable metadata.')).toBeVisible();
  await expect(page.getByText('PNG', { exact: true })).toBeVisible();
  watch.assertClean();
});

test('refuses a file that is not an image', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-metadata-viewer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('hello') });
  await expect(page.getByText(/not a JPEG, PNG, WebP, HEIC or TIFF image/)).toBeVisible();
  watch.assertClean();
});
