import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats SQL and reports a parse error with its position', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/sql-formatter');
  const input = page.getByRole('textbox', { name: 'SQL' });
  await input.fill('select a,b from t where x=1');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  x = 1',
  );
  await input.fill("select 'abc");
  await expect(page.getByText(/Line 1, column 8/)).toBeVisible();
  watch.assertClean();
});

test('the minifier route folds a query onto one line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/sql-minifier');
  await expect(page.getByRole('radio', { name: 'Minify' })).toBeChecked();
  await page.getByRole('textbox', { name: 'SQL' }).fill('select a ,\n  b -- note\nfrom t ;');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('select a,b from t;');
  watch.assertClean();
});
