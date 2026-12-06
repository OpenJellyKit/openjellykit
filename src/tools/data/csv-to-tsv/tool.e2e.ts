import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes tabs by default and keeps quoted commas in one field', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-to-tsv');
  await page.getByRole('textbox', { name: 'Input' }).fill('city,country\n"Paris, 75",France');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'city\tcountry\nParis, 75\tFrance',
  );
  await expect(
    page.getByText('2 rows converted from comma-separated to tab-separated.'),
  ).toBeVisible();
  watch.assertClean();
});
