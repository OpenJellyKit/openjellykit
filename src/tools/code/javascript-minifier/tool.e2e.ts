import { expect, openTool, test, watchPage } from '@e2e/support';

test('minifies JavaScript with the saving shown', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/javascript-minifier');
  await page
    .getByRole('textbox', { name: 'JavaScript' })
    .fill('function add(first, second) {\n  return first + second;\n}\nconsole.log(add(1, 2));');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'function add(d,n){return d+n}console.log(add(1,2));',
  );
  await expect(page.getByText(/smaller\.$/)).toBeVisible();
  watch.assertClean();
});
