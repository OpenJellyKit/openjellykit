import { expect, openTool, test, watchPage } from '@e2e/support';

test('encodes Base58, then decodes Z85 bytes as hex', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/base58-base85-codec');
  await page.getByRole('textbox', { name: 'Input' }).fill('simply a long string');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '2cFupjhnEsSn59qHXstmK2ffpLv2',
  );
  await page.getByRole('combobox', { name: 'Encoding' }).selectOption('z85');
  await page.getByRole('radio', { name: 'Decode' }).check({ force: true });
  await page.getByRole('textbox', { name: 'Input' }).fill('HelloWorld');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '86 4f d2 6f b5 59 f7 5b',
  );
  watch.assertClean();
});
