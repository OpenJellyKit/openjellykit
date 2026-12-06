import { expect, openTool, test, watchPage } from '@e2e/support';

test('compares two texts and highlights the changed characters', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/diff-checker');
  await page.getByRole('textbox', { name: 'Original text' }).fill('one\ntotal = 10;\nthree');
  await page.getByRole('textbox', { name: 'Changed text' }).fill('one\ntotal = 12;\nthree\nfour');
  await expect(page.getByText('1 line added, 0 lines removed, 1 line changed.')).toBeVisible();
  const table = page.getByRole('table');
  await expect(table.locator('del', { hasText: '0' })).toBeVisible();
  await expect(table.locator('ins', { hasText: '2' })).toBeVisible();
  await page.getByRole('radio', { name: 'Inline' }).check({ force: true });
  await expect(table.getByRole('row')).toHaveCount(6);
  watch.assertClean();
});

test('compares JSON by content', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/diff-checker');
  await page.getByRole('switch', { name: 'Compare as JSON' }).check();
  await page.getByRole('textbox', { name: 'Original text' }).fill('{"a":1,"b":2}');
  await page.getByRole('textbox', { name: 'Changed text' }).fill('{\n  "b": 2,\n  "a": 1\n}');
  await expect(
    page.getByText('The two texts are the same with the current settings.'),
  ).toBeVisible();
  watch.assertClean();
});
