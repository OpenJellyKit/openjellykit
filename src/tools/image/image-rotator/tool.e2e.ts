import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('turns an image a quarter right and straightens with a cropped result', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-rotator');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('400 × 300 px');

  await page.getByText('90° right', { exact: true }).click();
  await expect(preview).toContainText('300 × 400 px');
  const turned = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(turned.name).toBe('image-rotated-90.png');
  expect(pngSize(turned.bytes)).toEqual({ width: 300, height: 400 });

  await page.getByText('None', { exact: true }).click();
  await page.getByRole('slider', { name: 'Straighten' }).fill('10');
  // 4:3 at 10°: k = min(4/(4c+3s), 3/(4s+3c)) ≈ 0.8221, so 329 × 247.
  await expect(preview).toContainText('329 × 247 px');
  watch.assertClean();
});
