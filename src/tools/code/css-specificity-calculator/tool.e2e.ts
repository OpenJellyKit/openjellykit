import { expect, openTool, test, watchPage } from '@e2e/support';

test('names the most specific selector', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/css-specificity-calculator');
  await page.getByRole('textbox', { name: 'Selectors' }).fill('.nav .item a\n#logo');
  await expect(page.getByText('#logo wins, at (1, 0, 0).').first()).toBeVisible();
  watch.assertClean();
});
