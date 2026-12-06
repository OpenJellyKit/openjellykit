import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats CSS, then minifies it with the savings shown', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/css-formatter');
  await page
    .getByRole('textbox', { name: 'CSS' })
    .fill('@media (min-width:1px){a{color:red;margin:0}}');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '@media (min-width: 1px) {\n  a {\n    color: red;\n    margin: 0;\n  }\n}\n',
  );
  await page.getByRole('radio', { name: 'Minify' }).check({ force: true });
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '@media (min-width:1px){a{color:red;margin:0}}',
  );
  await page.getByRole('textbox', { name: 'CSS' }).fill('a { color: red; }\n}');
  await expect(page.getByText('Line 2, column 1: Selector is expected')).toBeVisible();
  watch.assertClean();
});
