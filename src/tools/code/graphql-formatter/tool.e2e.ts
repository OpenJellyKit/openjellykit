import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats GraphQL with its comments and reports a syntax error', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/graphql-formatter');
  const input = page.getByRole('textbox', { name: 'GraphQL' });
  await input.fill('query Q { a { b } } # keep me');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'query Q {\n  a {\n    b\n  }\n} # keep me\n',
  );
  await input.fill('query {\n  a(b: )\n}');
  await expect(page.getByText(/Line 2, column 8/)).toBeVisible();
  watch.assertClean();
});

test('reports schema problems without blocking the formatting', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/graphql-formatter');
  await page.getByRole('textbox', { name: 'GraphQL' }).fill('type Query { me: User }');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'type Query {\n  me: User\n}\n',
  );
  await expect(page.getByText(/Unknown type "User"/)).toBeVisible();
  watch.assertClean();
});
