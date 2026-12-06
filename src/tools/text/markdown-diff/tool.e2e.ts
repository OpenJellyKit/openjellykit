import { expect, openTool, test, watchPage } from '@e2e/support';

test('compares the sample by line and by rendered block', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-diff');
  await page.getByRole('button', { name: 'Load sample documents' }).click();
  await expect(page.getByText('4 lines added, 3 lines removed.')).toBeVisible();

  await page.getByRole('radio', { name: 'Rendered' }).check({ force: true });
  await expect(page.getByText('3 blocks added, 3 blocks removed.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Accounts' })).toBeVisible();
  watch.assertClean();
});
