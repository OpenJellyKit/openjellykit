import { expect, openTool, test, watchPage } from '@e2e/support';

test('wraps at the chosen width, then unwraps', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/word-wrap');
  const width = page.getByLabel('Line width');
  await width.fill('10');
  await page.getByRole('textbox', { name: 'Text' }).fill('the quick brown fox jumps');
  const result = page.getByRole('textbox', { name: 'Result' });
  await expect(result).toHaveValue('the quick\nbrown fox\njumps');
  await page.getByRole('radio', { name: 'Unwrap' }).check({ force: true });
  await page.getByRole('textbox', { name: 'Text' }).fill('the quick\nbrown fox\njumps');
  await expect(result).toHaveValue('the quick brown fox jumps');
  watch.assertClean();
});
