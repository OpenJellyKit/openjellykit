import { expect, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('filters the table and downloads a template at the exact size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/social-image-size-guide');
  await page.getByLabel('Platform', { exact: true }).selectOption('youtube');
  await expect(page.getByText('5 sizes listed.')).toBeVisible();
  await page.getByLabel('Template', { exact: true }).selectOption('yt-banner');
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(file.name).toBe('yt-banner-2560x1440-template.png');
  expect(pngSize(file.bytes)).toEqual({ width: 2560, height: 1440 });
  watch.assertClean();
});
