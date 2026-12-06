import { expect, openTool, test, watchPage } from '@e2e/support';

test('starts at the 1640 × 624 Facebook cover size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/facebook-cover-image');
  await expect(page.getByText('1640 × 624 px').first()).toBeVisible();
  await expect(page.getByLabel('Size', { exact: true })).toHaveValue('facebook-cover');
  watch.assertClean();
});
