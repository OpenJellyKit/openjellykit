import { expect, openTool, test, watchPage } from '@e2e/support';

test('cleans a pasted list and shows what it rejected', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/email-list-cleaner');
  await page
    .getByRole('textbox', { name: 'Email list' })
    .fill('Zed@B.org\nann@b.org; zed@b.org\nBob <bob@a.com>\nnot-an-address');
  const result = page.getByRole('textbox', { name: 'Result' });
  await expect(result).toHaveValue('bob@a.com\nann@b.org\nzed@b.org');
  await page.getByText('Rejected entries', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Rejected entries' })).toBeChecked();
  await expect(result).toHaveValue('not-an-address');
  watch.assertClean();
});
