import { expect, openTool, test, watchPage } from '@e2e/support';

test('compares the sample documents in the worker', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/json-diff');
  await page.getByRole('button', { name: 'Load sample documents' }).click();
  await expect(page.getByText('6 differences found.')).toBeVisible();
  await expect(page.getByRole('cell', { name: '$.owners[1].role' })).toBeVisible();
  watch.assertClean();
});

test('names the document that is not valid JSON', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/json-diff');
  await page.getByRole('textbox', { name: 'Original JSON' }).fill('{"a": 1}');
  await page.getByRole('textbox', { name: 'Changed JSON' }).fill('{"a": }');
  await expect(page.getByText('The changed document is not valid JSON.')).toBeVisible();
  await expect(page.getByText(/Line 1, column 7/)).toBeVisible();
  watch.assertClean();
});
