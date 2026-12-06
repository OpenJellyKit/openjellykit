import { PDFDocument } from 'pdf-lib';
import * as XLSX from 'xlsx';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

function makeWorkbook(): Buffer {
  const book = XLSX.utils.book_new();
  const orders = [['Order', 'Customer', 'Amount']];
  for (let row = 1; row <= 30; row += 1)
    orders.push([String(row), `Customer ${row}`, `${row * 7}`]);
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(orders), 'Orders');
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Region', 'Total'],
      ['North', 120],
      ['South', 95],
    ]),
    'Summary',
  );
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

test('prints every sheet of a workbook, each on its own page', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/excel-to-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'orders.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: makeWorkbook(),
  });
  await expect(page.getByText('Excel workbook: 2 sheets, 34 rows in all')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download PDF' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('orders.pdf');
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  watch.assertClean();
});

test('names a file that is not a spreadsheet', async ({ page }) => {
  await openTool(page, 'pdf/excel-to-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('not a workbook'),
  });
  await expect(
    page.getByText('fake.xlsx is not a spreadsheet this tool can read.', { exact: false }).first(),
  ).toBeVisible({ timeout: 15_000 });
});
