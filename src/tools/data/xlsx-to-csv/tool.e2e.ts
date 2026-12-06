import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function workbook(rows: (string | number)[][]): Promise<Buffer> {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Data');
  return Buffer.from(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Uint8Array);
}

test('exports the sheet of a workbook as CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/xlsx-to-csv');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'report.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbook([
      ['name', 'note'],
      ['Zoë', 'a, b'],
      ['Ada', 42],
    ]),
  });
  await page.getByRole('button', { name: 'Convert to CSV', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save report.csv', exact: true }).click(),
  );
  expect(saved.name).toBe('report.csv');
  expect(saved.bytes.toString('utf8')).toBe('name,note\nZoë,"a, b"\nAda,42\n');
  watch.assertClean();
});

test('says so when the file is not a workbook', async ({ page }) => {
  await openTool(page, 'data/xlsx-to-csv');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('not a spreadsheet'),
  });
  await page.getByRole('button', { name: 'Convert to CSV', exact: true }).click();
  await expect(page.getByText('This is not an Excel or OpenDocument spreadsheet.')).toBeVisible();
});
