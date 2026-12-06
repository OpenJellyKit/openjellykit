import { expect, openTool, test, watchPage } from '@e2e/support';

test('builds a table from pasted CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-table-generator');
  await page.getByRole('textbox', { name: 'Table data' }).fill('City,Rain\nOslo,<b>wet</b>');
  await expect(page.getByRole('columnheader', { name: 'City' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '<b>wet</b>' })).toBeVisible();
  await expect(page.getByText('<td>&lt;b&gt;wet&lt;/b&gt;</td>', { exact: false })).toBeVisible();
  watch.assertClean();
});
