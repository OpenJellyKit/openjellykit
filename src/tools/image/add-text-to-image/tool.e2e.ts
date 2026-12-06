import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('writes on the picture, then adds a caption bar below it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/add-text-to-image');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('400 × 300 px');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Hello there');
  await expect(page.getByRole('img', { name: /Hello there/ })).toBeVisible();

  await page.getByText('Bar below', { exact: true }).click();
  await expect(preview).not.toContainText('400 × 300 px');
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('image-captioned.png');
  const size = pngSize(file.bytes);
  expect(size.width).toBe(400);
  expect(size.height).toBeGreaterThan(300);
  watch.assertClean();
});
