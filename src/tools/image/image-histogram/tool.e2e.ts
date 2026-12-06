import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('measures a picture and draws four histograms', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-histogram');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(40, 30) });
  await expect(page.getByText('Measured 1,200 visible pixels of a 40 × 30 image.')).toBeVisible();
  await expect(page.getByRole('img', { name: /histogram, linear scale/ })).toHaveCount(4);
  await page.getByRole('radio', { name: 'Logarithmic' }).check({ force: true });
  await expect(page.getByRole('img', { name: /histogram, logarithmic scale/ })).toHaveCount(4);
  await expect(page.getByRole('table').first()).toBeVisible();
  watch.assertClean();
});
