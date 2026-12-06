import { expect, openTool, test, watchPage } from '@e2e/support';

test('works out the speed for the starting journey', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/speed-distance-time');
  await expect(page.getByText('The speed is 85.714 km/h.').first()).toBeVisible();
  watch.assertClean();
});
