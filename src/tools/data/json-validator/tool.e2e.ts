import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports the position of an error and confirms a fixed document', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/json-validator');
  const input = page.getByRole('textbox', { name: 'JSON' });
  await input.fill('{\n  "a": [1, 2,]\n}');
  await expect(
    page.getByText('Not valid JSON. The first problem is at line 2, column 13.'),
  ).toBeVisible();
  await expect(page.getByText('There is a comma after the last item.')).toBeVisible();
  await input.fill('{\n  "a": [1, 2]\n}');
  await expect(page.getByText('Valid JSON.', { exact: true })).toBeVisible();
  watch.assertClean();
});
