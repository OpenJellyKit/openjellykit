import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts Markdown and removes unsafe HTML', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-to-html');
  await page
    .getByRole('textbox', { name: 'Markdown' })
    .fill('# Hi\n\n<b onclick="x()">bold</b><script>x()</script>');
  await expect(page.getByRole('textbox', { name: 'HTML' })).toHaveValue(
    '<h1>Hi</h1>\n<p><b>bold</b></p>\n',
  );
  await expect(page.getByText('Unsafe HTML in the Markdown')).toBeVisible();
  watch.assertClean();
});
