import { expect, openTool, test, watchPage } from '@e2e/support';

test('turns pasted spreadsheet cells into an aligned table', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-table-generator');
  await page
    .getByRole('textbox', { name: 'CSV or cells copied from a spreadsheet' })
    .fill('Name\tAge\nAda\t36\nAlan | T.\t41');
  const result = page.getByRole('textbox', { name: 'Markdown table' });
  await expect(result).toHaveValue(
    '| Name       | Age |\n| ---------- | --- |\n| Ada        | 36  |\n| Alan \\| T. | 41  |\n',
  );
  await page.getByRole('radio', { name: 'Right' }).check({ force: true });
  await expect(result).toHaveValue(/\| ---------: \| --: \|/);
  await expect(page.getByText('A table of 2 rows and 2 columns.')).toBeVisible();
  watch.assertClean();
});
