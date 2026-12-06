import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts the starting Pacific time to Central Time', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/pst-to-cst');
  await expect(page.getByRole('combobox', { name: 'From time zone' })).toHaveValue(
    'America/Los_Angeles',
  );
  await expect(page.getByRole('combobox', { name: 'To time zone' })).toHaveValue('America/Chicago');
  await expect(page.getByRole('combobox', { name: 'Second time zone' })).toHaveValue('none');
  // The starting date is fixed (1 July 2026), so the answer is too: PDT to CDT.
  await expect(page.getByText('09:00 in Los Angeles is 11:00 in Chicago.')).toBeVisible();
  watch.assertClean();
});
