import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts HTML with a table to Markdown in the browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/html-to-markdown');
  await page
    .getByRole('textbox', { name: 'HTML' })
    .fill(
      '<h2>Plan</h2><table><tr><th>A</th><th align="right">B</th></tr><tr><td>1</td><td align="right">2</td></tr></table>',
    );
  await expect(page.getByRole('textbox', { name: 'Markdown' })).toHaveValue(
    '## Plan\n\n| A | B |\n| --- | ---: |\n| 1 | 2 |',
  );
  watch.assertClean();
});
