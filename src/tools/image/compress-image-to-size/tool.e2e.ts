import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('brings a PNG under a 3 KB target as JPEG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/compress-image-to-size');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: makePng(640, 480),
  });
  await expect(page.getByText('640 × 480 px')).toBeVisible();
  await page.getByLabel('Target size', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-3kb.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  expect(jpg.bytes.length).toBeLessThanOrEqual(3000);
  watch.assertClean();
});

test('reports the smallest size when shrinking is off', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/compress-image-to-size');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: makePng(640, 480),
  });
  await page.getByLabel('Target size', { exact: true }).fill('1');
  await page.getByRole('switch', { name: 'Shrink the dimensions if needed' }).click();
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.getByRole('alert').first()).toContainText(
    'At the lowest quality allowed this image is still',
  );
  watch.assertClean();
});
