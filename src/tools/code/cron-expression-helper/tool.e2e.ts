import { expect, openTool, test, watchPage } from '@e2e/support';

test('explains an expression and lists runs in UTC', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/cron-expression-helper');
  await page.getByRole('combobox', { name: 'Time zone' }).selectOption('UTC');
  await page.getByRole('textbox', { name: 'Cron expression' }).fill('30 9 * * 1-5');
  // Exact: the page's introduction quotes the same description.
  await expect(page.getByText('At 09:30, Monday through Friday', { exact: true })).toBeVisible();
  await expect(page.getByText('Next runs in UTC')).toBeVisible();
  await page.getByRole('textbox', { name: 'Hour', exact: true }).fill('18');
  await expect(page.getByRole('textbox', { name: 'Cron expression' })).toHaveValue('30 18 * * 1-5');
  await page.getByRole('textbox', { name: 'Cron expression' }).fill('0 0 31 2 *');
  await expect(page.getByText('This expression never matches a real date')).toBeVisible();
  watch.assertClean();
});
