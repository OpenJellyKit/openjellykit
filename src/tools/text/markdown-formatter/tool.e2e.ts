import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats Markdown in the background worker', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-formatter');
  await page.getByRole('textbox', { name: 'Markdown' }).fill('Title\n=====\n\n* one\n* two\n');
  await expect(page.getByRole('textbox', { name: 'Formatted' })).toHaveValue(
    '# Title\n\n- one\n- two\n',
  );
  watch.assertClean();
});
