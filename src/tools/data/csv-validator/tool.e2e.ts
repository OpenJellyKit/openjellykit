import { expect, openTool, test, watchPage } from '@e2e/support';

test('lists the problems in pasted CSV by line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-validator');
  await page.getByRole('textbox', { name: 'CSV' }).fill('id,name\n1,Ada\n2\n3,Lin,extra');
  await expect(page.getByText('2 errors found.')).toBeVisible();
  await expect(page.getByRole('cell', { name: '1 field instead of 2.' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '3 fields instead of 2.' })).toBeVisible();
  watch.assertClean();
});
