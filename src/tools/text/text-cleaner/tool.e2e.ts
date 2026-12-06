import { expect, openTool, test, watchPage } from '@e2e/support';

test('cleans with the default steps and reports what it removed', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/text-cleaner');
  await page.getByRole('textbox', { name: 'Text' }).fill('  a   b  \n\n\tc\n');
  await expect(page.getByRole('textbox', { name: 'Cleaned' })).toHaveValue('a b\nc\n');
  await expect(
    page.getByText('2 lines out. Removed 1 empty line.', { exact: false }),
  ).toBeVisible();
  watch.assertClean();
});

test('a preset starts with its own step', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/sort-lines');
  await page.getByRole('textbox', { name: 'Text' }).fill('pear\n apple\nfig');
  await expect(page.getByRole('textbox', { name: 'Cleaned' })).toHaveValue(' apple\nfig\npear');
  watch.assertClean();
});
