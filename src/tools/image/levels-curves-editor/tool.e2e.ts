import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('previews a photo and follows the curve sliders', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/levels-curves-editor');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(60, 40) });
  await expect(
    page.getByRole('img', { name: /current levels and curves; RGB selected/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', {
      name: 'RGB tone curve: input 64 becomes 64, 128 becomes 128, 192 becomes 192.',
    }),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'Red' }).check({ force: true });
  const midtones = page.getByRole('slider', { name: 'Curve: midtones (input 128)' });
  await midtones.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('img', {
      name: 'Red tone curve: input 64 becomes 64, 128 becomes 130, 192 becomes 192.',
    }),
  ).toBeVisible();
  watch.assertClean();
});
