import { expect, openTool, test, watchPage } from '@e2e/support';

test('starts with 100 CSV rows from the users template', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/mock-csv-generator');
  const result = page.getByRole('textbox', { name: 'Data' });
  await expect(result).toHaveValue(
    /^id,firstName,lastName,email,username,phone,birthDate,active,createdAt\r?\n1,/,
  );
  const lines = (await result.inputValue()).trimEnd().split(/\r?\n/);
  expect(lines).toHaveLength(101);
  await page.getByRole('textbox', { name: 'Schema' }).fill('code: sku\nqty: integer(1, 1)');
  await expect(result).toHaveValue(/^code,qty\r?\nSKU-[A-Z2-9]{6},1\r?\n/);
  watch.assertClean();
});
