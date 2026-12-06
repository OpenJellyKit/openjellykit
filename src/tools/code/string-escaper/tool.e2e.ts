import { expect, openTool, test, watchPage } from '@e2e/support';

test('escapes for JavaScript and reads it back', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/string-escaper');
  await page.getByRole('textbox', { name: 'Text' }).fill('say "hi"\\now');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('say \\"hi\\"\\\\now');
  await page.getByText('Unescape', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Unescape' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Text' }).fill('"tab\\there"');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('tab\there');
  watch.assertClean();
});
