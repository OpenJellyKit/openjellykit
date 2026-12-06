import { expect, makeHeic, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('converts a rotated HEIC photo to a lossless upright PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/heic-to-png');
  await expect(page.getByLabel('Save as')).toHaveValue('png');

  await page.locator('input[type="file"]').setInputFiles({
    name: 'portrait.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32, { rotation: 90 }),
  });
  await expect(page.getByText('HEIC, 32 × 48 px')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Convert images' }).click();
  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save portrait.png', exact: true }).click({ timeout: 30_000 }),
  );
  expect(png.name).toBe('portrait.png');
  expect(pngSize(png.bytes)).toEqual({ width: 32, height: 48 });
  watch.assertClean();
});
