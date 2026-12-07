import { expect, openTool, test, watchPage } from '@e2e/support';

test('lists links by default and emails when switched', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/extract-urls');
  await page
    .getByRole('textbox', { name: 'Text to search' })
    .fill('Read https://b.example.com/x. Mail ann@example.com or see (www.a.example.org).');
  await expect(page.getByRole('textbox', { name: 'Found' })).toHaveValue(
    'https://b.example.com/x\nwww.a.example.org',
  );
  await page.getByRole('combobox', { name: 'Find' }).selectOption('emails');
  await expect(page.getByRole('textbox', { name: 'Found' })).toHaveValue('ann@example.com');
  watch.assertClean();
});
