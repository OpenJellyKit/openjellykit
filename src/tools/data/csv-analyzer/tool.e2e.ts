import { expect, openTool, test, watchPage } from '@e2e/support';

test('profiles pasted CSV in the background and lists outliers', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-analyzer');
  await page
    .getByRole('textbox', { name: 'CSV' })
    .fill('city,temp\nOslo,4\nLima,19\nCairo,23\nPerth,21\nQuito,14\nNuuk,-40\n');
  await expect(page.getByText('Profiled 6 rows in 2 columns.')).toBeVisible();
  await expect(page.getByText('temp: outliers')).toBeVisible();
  watch.assertClean();
});
