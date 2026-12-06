import { expect, openTool, test, watchPage } from '@e2e/support';

test('encodes with Caesar and Vigenère', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/classical-ciphers');
  await page.getByRole('textbox', { name: 'Input' }).fill('Hello, World!');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('Khoor, Zruog!');
  await page.getByRole('combobox', { name: 'Cipher' }).selectOption('vigenere');
  await page.getByRole('textbox', { name: 'Input' }).fill('ATTACKATDAWN');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('LXFOPVEFRNHR');
  watch.assertClean();
});
