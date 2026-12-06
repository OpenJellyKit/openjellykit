import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports the empty cells of the sample, and of an opened file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-missing-values');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  await expect(page.getByText('7 empty cells in 5 of 6 columns.')).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'people.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('a,b\n1,\n2,3'),
  });
  await expect(page.getByText('1 empty cell in 1 of 2 columns.')).toBeVisible();
  watch.assertClean();
});
