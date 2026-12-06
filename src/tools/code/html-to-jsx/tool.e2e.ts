import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts HTML to JSX and reports removed handlers', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-to-jsx');
  await page
    .getByRole('textbox', { name: 'HTML' })
    .fill('<label class="note" for="a" style="font-size: 12px" onclick="go()">Hi<br></label>');
  await expect(page.getByRole('textbox', { name: 'JSX' })).toHaveValue(
    '<label className="note" htmlFor="a" style={{ fontSize: \'12px\' }}>Hi<br /></label>\n',
  );
  await expect(page.getByText('Removed the inline event handler onclick')).toBeVisible();
  watch.assertClean();
});
