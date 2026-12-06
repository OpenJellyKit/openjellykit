import { expect, openTool, test, watchPage } from '@e2e/support';

test('joins the sample tables in the worker', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-join');
  await page.getByRole('button', { name: 'Load sample tables' }).click();
  await expect(
    page.getByText('5 rows in the result; 4 of 5 left rows found a match.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Joined CSV' })).toHaveValue(
    /^order_id,customer_id,total,placed_on,name,city\n1001,C-7,49\.90,2026-03-02,"Okafor, Avery",Lisbon\n/,
  );
  watch.assertClean();
});

test('names the side whose key column is missing', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-join');
  await page.getByRole('textbox', { name: 'Left CSV' }).fill('a,b\n1,2');
  await page.getByRole('textbox', { name: 'Right CSV' }).fill('a,c\n1,3');
  await page.getByRole('textbox', { name: 'Right key columns' }).fill('zz');
  await expect(page.getByText('Right table: There is no column called “zz”.')).toBeVisible();
  watch.assertClean();
});
