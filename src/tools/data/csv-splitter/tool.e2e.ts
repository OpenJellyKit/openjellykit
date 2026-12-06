import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

test('splits a file into parts that each keep the header', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-splitter');
  await page.getByLabel('Rows per file').fill('2');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'orders.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('id,city\n1,"Oslo, NO"\n2,Lima\n3,Rome\n'),
  });
  await page.getByRole('button', { name: 'Split CSV' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click({ timeout: 30_000 }),
  );
  expect(unzip(saved.bytes)).toEqual({
    'orders-part-001.csv': 'id,city\n1,"Oslo, NO"\n2,Lima\n',
    'orders-part-002.csv': 'id,city\n3,Rome\n',
  });
  watch.assertClean();
});
