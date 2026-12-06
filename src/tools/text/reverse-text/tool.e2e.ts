import { expect, openTool, test, watchPage } from '@e2e/support';

test('reverses characters and word order', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/reverse-text');
  await page.getByRole('textbox', { name: 'Input' }).fill('stressed 👍🏽');
  await expect(page.getByRole('textbox', { name: 'Reversed' })).toHaveValue('👍🏽 desserts');
  await page.getByText('Word order', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Reversed' })).toHaveValue('👍🏽 stressed');
  watch.assertClean();
});
