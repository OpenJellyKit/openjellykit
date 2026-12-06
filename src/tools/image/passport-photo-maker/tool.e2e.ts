import {
  expect,
  makePng,
  openTool,
  otherWayToSave,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

test('makes a 2 × 2 in photo and a printable PDF sheet', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/passport-photo-maker');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: makePng(300, 400) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('600 × 600 px');
  const jpeg = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.jpg/ }).click(),
  );
  expect(jpeg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');

  await page.getByRole('radio', { name: 'Print sheet' }).check({ force: true });
  await expect(preview).toContainText('1200 × 1800 px');
  await expect(page.getByText(/^2 photos of 50.8 × 50.8 mm/)).toBeVisible();
  const pdf = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Download sheet as PDF')).click(),
  );
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  watch.assertClean();
});
