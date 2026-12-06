import { expect, openTool, test, watchPage } from '@e2e/support';

test('builds a quoted command from the form', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/curl-generator');
  const command = page.getByLabel('Generated curl command');
  await expect(command).toHaveText(
    "curl 'https://api.example.com/v1/items?limit=10' -H 'Accept: application/json'",
  );

  await page.getByRole('combobox', { name: 'Method' }).selectOption('POST');
  await page.getByRole('group', { name: 'Body' }).getByText('JSON', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'JSON' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Body content' }).fill(`{"note":"it's"}`);
  await expect(command).toContainText(`--data-raw '{"note":"it'\\''s"}'`);
  await expect(page.getByLabel('Multi-line version', { exact: true }).last()).toContainText(
    "-H 'Content-Type: application/json' \\",
  );

  await page.getByRole('textbox', { name: 'Body content' }).fill('{"note":');
  await expect(
    page.getByRole('alert').filter({ hasText: 'The body is not valid JSON' }),
  ).toBeVisible();
  watch.assertClean();
});
