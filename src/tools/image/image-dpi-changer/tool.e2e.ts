import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('records 300 DPI in a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-dpi-changer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(40, 30) });
  await expect(page.getByText('No DPI recorded')).toBeVisible();
  await page.getByRole('button', { name: 'Set DPI' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo.png', exact: true }).click(),
  );
  const at = file.bytes.indexOf('pHYs');
  expect(at).toBeGreaterThan(0);
  expect(file.bytes.readUInt32BE(at + 4)).toBe(11811);
  expect(file.bytes[at + 12]).toBe(1);
  watch.assertClean();
});
