import {
  expect,
  makeHeic,
  makePng,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

test('crops a photo to a circle at a chosen diameter', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/circle-crop');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('300 × 300 px');
  await page.getByLabel('Diameter').selectOption('256');
  await expect(preview).toContainText('256 × 256 px');
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('avatar-circle.png');
  expect(pngSize(file.bytes)).toEqual({ width: 256, height: 256 });
  watch.assertClean();
});

test('crops an iPhone HEIC photo in every browser, the right way up', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/circle-crop');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'portrait.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32, { rotation: 90 }),
  });
  // Turned upright by the decoder: 32 wide, 48 tall.
  await expect(page.getByText('32 × 48 px')).toBeVisible({ timeout: 30_000 });
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 32, height: 32 });
  watch.assertClean();
});
