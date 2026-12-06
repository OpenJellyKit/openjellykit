import { expect, openTool, test, watchPage } from '@e2e/support';

// A preset of code/tracking-link-cleaner: it opens removing utm_ tags only.
test('removes only utm_ tags, and can switch to every tracker', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/utm-remover');
  await expect(page.locator('h1')).toHaveText('UTM Remover');
  await expect(page.getByRole('radio', { name: 'Only utm_ parameters' })).toBeChecked();

  const result = page.getByRole('textbox', { name: 'Cleaned' });
  await page
    .getByRole('textbox', { name: 'Links or text' })
    .fill('Read https://x.test/a?id=7&utm_source=mail&fbclid=Q1 today.');
  await expect(result).toHaveValue('Read https://x.test/a?id=7&fbclid=Q1 today.');

  await page.getByText('All known trackers', { exact: true }).click();
  await expect(result).toHaveValue('Read https://x.test/a?id=7 today.');
  watch.assertClean();
});
