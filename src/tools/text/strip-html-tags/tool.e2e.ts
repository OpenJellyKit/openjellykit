import { expect, openTool, test, watchPage } from '@e2e/support';

test('turns HTML into plain text without running it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/strip-html-tags');
  await page
    .getByRole('textbox', { name: 'HTML' })
    .fill('<h1>Hi &amp; bye</h1><img src="https://example.com/x.png"><p>One<br>two</p>');
  await expect(page.getByRole('textbox', { name: 'Plain text' })).toHaveValue(
    'Hi & bye\n\nOne\ntwo',
  );
  watch.assertClean();
});
