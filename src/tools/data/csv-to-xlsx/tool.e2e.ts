import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('combines two CSV files into one workbook with a sheet each', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-to-xlsx');
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'sales.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('region,total\nZürich,1200.5\n'),
    },
    { name: 'codes.csv', mimeType: 'text/csv', buffer: Buffer.from('zip\n02134\n') },
  ]);
  await page.getByRole('button', { name: 'Convert to Excel', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download combined.xlsx' }).click(),
  );
  expect(saved.name).toBe('combined.xlsx');
  const XLSX = await import('xlsx');
  const book = XLSX.read(saved.bytes, { type: 'buffer' });
  expect(book.SheetNames).toEqual(['sales', 'codes']);
  expect(book.Sheets.sales?.B2?.v).toBe(1200.5);
  expect(book.Sheets.codes?.A2?.v).toBe('02134');
  watch.assertClean();
});
