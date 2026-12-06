import { expect, openTool, test, watchPage } from '@e2e/support';

test('counts letters and pairs', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/letter-frequency');
  await page.getByRole('textbox', { name: 'Text' }).fill('banana');
  await expect(page.getByText('6 letters counted, 3 different.')).toBeVisible();
  await expect(page.getByRole('cell', { name: '50.00%' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'AN', exact: true })).toBeVisible();
  watch.assertClean();
});
