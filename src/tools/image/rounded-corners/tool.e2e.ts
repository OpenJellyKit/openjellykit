import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('rounds the corners of a PNG and keeps its size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/rounded-corners');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: makePng(60, 40) });
  await expect(page.getByText('60 × 40 px')).toBeVisible();
  await page.getByRole('button', { name: 'Round corners' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save card-rounded.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 60, height: 40 });
  watch.assertClean();
});
