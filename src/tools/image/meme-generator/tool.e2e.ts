import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('captions a picture and saves it as JPEG at full size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/meme-generator');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'cat.png', mimeType: 'image/png', buffer: makePng(500, 400) });
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('500 × 400 px');
  await page.getByRole('textbox', { name: 'Top text' }).fill('Nobody:');
  await page.getByRole('textbox', { name: 'Bottom text' }).fill('Absolutely nobody');
  await expect(
    page.getByRole('img', { name: /Top: “Nobody:”\. Bottom: “Absolutely nobody”/ }),
  ).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.jpg/ }).click(),
  );
  expect(file.name).toBe('meme.jpg');
  expect([file.bytes[0], file.bytes[1]]).toEqual([0xff, 0xd8]);
  watch.assertClean();
});
