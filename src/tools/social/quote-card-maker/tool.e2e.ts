import { expect, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('downloads the quote card at the chosen size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/quote-card-maker');
  await page.getByLabel('Size', { exact: true }).selectOption('story');
  await expect(page.getByText('1080 × 1920 px').first()).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('quote-card-1080x1920.png');
  expect(pngSize(file.bytes)).toEqual({ width: 1080, height: 1920 });
  watch.assertClean();
});
