import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('compares two images in every view', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-compare');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([
      { name: 'before.png', mimeType: 'image/png', buffer: makePng(40, 20) },
      { name: 'after.png', mimeType: 'image/png', buffer: makePng(40, 20) },
    ]);
  await expect(page.getByText('after.png: 40 × 20 px')).toBeVisible();
  await expect(page.getByRole('img', { name: /before\.png on the left 50%/ })).toBeVisible();

  await page.getByRole('group', { name: 'View' }).getByText('Side by side').click();
  await expect(page.getByRole('img', { name: 'Second image, after.png' })).toBeVisible();

  await page.getByRole('group', { name: 'View' }).getByText('Difference').click();
  await expect(page.getByText('The images are identical, pixel for pixel.')).toBeVisible();
  await expect(page.getByRole('img', { name: /Difference map: 0 changed pixels/ })).toBeVisible();
  watch.assertClean();
});
