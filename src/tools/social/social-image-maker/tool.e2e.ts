import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('downloads a PNG at the chosen size, with a photo and a logo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/social-image-maker');
  await expect(page.getByText('1080 × 1080 px').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /safe areas marked/ })).toBeVisible();

  await page.getByLabel('Size', { exact: true }).selectOption('x-header');
  await expect(page.getByText('1500 × 500 px').first()).toBeVisible();

  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByText('photo.png')).toBeVisible();
  await page
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(80, 40) });
  await expect(page.getByText('logo.png')).toBeVisible();

  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('x-header-1500x500.png');
  expect(pngSize(file.bytes)).toEqual({ width: 1500, height: 500 });
  watch.assertClean();
});

test('the link preview route starts at 1200 × 630', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/open-graph-image-maker');
  await expect(page.getByText('1200 × 630 px').first()).toBeVisible();
  watch.assertClean();
});

test('warns when the text is hard to read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/instagram-post-image');
  await page.getByRole('group', { name: 'Background' }).getByText('Solid color').click();
  const hex = page.getByRole('textbox', { name: 'Main color' }).last();
  await hex.fill('#f0f0f0');
  await hex.press('Enter');
  await expect(page.getByText(/contrast of 1\.1:1/)).toBeVisible();
  watch.assertClean();
});
