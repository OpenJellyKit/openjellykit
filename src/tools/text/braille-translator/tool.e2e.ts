import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes Braille and reads it back', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/braille-translator');
  await page.getByRole('textbox', { name: 'Input' }).fill('Hello 2b');
  await expect(page.getByRole('textbox', { name: 'Translation' })).toHaveValue('⠠⠓⠑⠇⠇⠕ ⠼⠃⠰⠃');
  await page.getByText('Braille to text', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Input' }).fill('⠠⠠⠝⠁⠎⠁ ⠼⠁⠃');
  await expect(page.getByRole('textbox', { name: 'Translation' })).toHaveValue('NASA 12');
  watch.assertClean();
});
