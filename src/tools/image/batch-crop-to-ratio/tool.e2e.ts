import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('crops a 64 × 48 PNG to a 48 × 48 square PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-crop-to-ratio');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'tile.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48),
  });
  await expect(page.getByText('64 × 48 px')).toBeVisible();
  await page.getByRole('button', { name: 'Crop all' }).click();
  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save tile-cropped.png', exact: true }).click(),
  );
  expect(png.bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
  expect(png.bytes.readUInt32BE(16)).toBe(48);
  expect(png.bytes.readUInt32BE(20)).toBe(48);
  watch.assertClean();
});
