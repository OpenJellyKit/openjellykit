import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats JavaScript, then reports a syntax error', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/javascript-formatter');
  const input = page.getByRole('textbox', { name: 'Code' });
  await input.fill('function f(x){return x*2}');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'function f(x) {\n  return x * 2;\n}\n',
  );
  await input.fill('let x = ;');
  await expect(page.getByText('This JavaScript could not be read')).toBeVisible();
  watch.assertClean();
});
