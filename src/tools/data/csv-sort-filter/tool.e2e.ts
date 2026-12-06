import { expect, openTool, test, watchPage } from '@e2e/support';

const ORDERS = 'id,city,total\n1,Lisbon,128.40\n2,Osaka,59\n3,Oslo,240.15\n4,lisbon,9.5';

test('filters and sorts a pasted CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-sort-filter');
  await page.getByRole('textbox', { name: 'CSV' }).fill(ORDERS);
  await page.getByRole('textbox', { name: 'Sort by' }).fill('total desc');
  await page.getByRole('textbox', { name: 'Keep rows where' }).fill('city contains lisbon');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'id,city,total\n1,Lisbon,128.40\n4,lisbon,9.5',
  );
  await expect(page.getByText('Kept 2 of 4 rows. Sorted by 1 column.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Keep rows where' }).fill('price > 5');
  await expect(
    page.getByText('Line 1 of the conditions: There is no column called “price”.'),
  ).toBeVisible();
  watch.assertClean();
});
