import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts in JPEG mode and flattens a transparent PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/png-to-jpg');
  await expect(page.getByLabel('Save as')).toHaveValue('jpeg');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'badge.png',
    mimeType: 'image/png',
    buffer: makePng(32, 32, { alpha: true }),
  });
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save badge.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  watch.assertClean();
});
