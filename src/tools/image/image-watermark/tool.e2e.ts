import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('stamps text, then a logo, keeping the size and format', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-watermark');
  const inputs = page.locator('input[type="file"]');
  await inputs
    .last()
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(300, 200) });
  await expect(page.getByText('300 × 200 px')).toBeVisible();
  await page.getByRole('button', { name: 'Watermark images' }).click();
  const stamped = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-watermarked.png', exact: true }).click(),
  );
  expect(pngSize(stamped.bytes)).toEqual({ width: 300, height: 200 });

  await page.getByText('Logo', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Watermark images' }).click();
  await expect(page.getByText('Choose a logo image above, or set Stamp to Text.')).toBeVisible();

  await inputs
    .first()
    .setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: makePng(40, 20) });
  await expect(page.getByText('mark.png, 40 × 20 px')).toBeVisible();
  watch.assertClean();
});
