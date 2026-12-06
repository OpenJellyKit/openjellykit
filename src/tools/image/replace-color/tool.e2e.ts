import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('replaces a color and keeps the PNG format', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/replace-color');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'pic.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48),
  });
  await expect(page.getByText('64 × 48 px')).toBeVisible();
  // The test image's top-left corner is (0, 0, 140).
  await page.getByRole('textbox', { name: 'Color to replace', exact: true }).fill('#00008c');
  await page.getByRole('button', { name: 'Replace color' }).click();
  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save pic-recolored.png', exact: true }).click(),
  );
  expect(png.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  watch.assertClean();
});

test('says so when no pixel matches', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/replace-color');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'pic.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48),
  });
  await page.getByRole('textbox', { name: 'Color to replace', exact: true }).fill('#ffffff');
  await page.getByRole('button', { name: 'Replace color' }).click();
  await expect(page.getByRole('alert').first()).toContainText(
    'No pixel in this image is close enough to #ffffff.',
  );
  watch.assertClean();
});
