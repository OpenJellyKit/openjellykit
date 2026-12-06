import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

const ROWS = [
  ['Item', 'Qty', 'Price'],
  ['Apples, red', '12', '1,234.50'],
  ['Pears', '7', '3.25'],
  ['=Plums', '140', '0.99'],
];

/** A page with a table drawn as text at grid positions, figures right-aligned. */
async function tablePdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595.28, 841.89]);
  page.drawText('Stock list', { x: 72, y: 760, size: 16, font });
  ROWS.forEach((row, r) => {
    const y = 720 - r * 16;
    page.drawText(row[0]!, { x: 72, y, size: 11, font });
    for (const [c, right] of [
      [1, 300],
      [2, 420],
    ] as const) {
      const text = row[c]!;
      page.drawText(text, { x: right - font.widthOfTextAtSize(text, 11), y, size: 11, font });
    }
  });
  return Buffer.from(await pdf.save());
}

async function findTables(page: Page) {
  await openTool(page, 'pdf/pdf-table-extractor');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'stock.pdf', mimeType: 'application/pdf', buffer: await tablePdf() });
  await page.getByRole('button', { name: 'Find tables' }).click({ timeout: 30_000 });
  await expect(page.getByText('Found 1 table on 1 of 1 page read.')).toBeVisible({
    timeout: 30_000,
  });
}

test('finds a table and saves it as CSV, formula-like cells protected', async ({ page }) => {
  const watch = watchPage(page);
  await findTables(page);
  await expect(page.getByRole('table', { name: 'Page 1, table 1' })).toContainText('1,234.50');
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download CSV' }).click(),
  );
  expect(saved.savedAs).toBe('stock.csv');
  expect(saved.bytes.toString('utf8')).toBe(
    'Item,Qty,Price\r\n"Apples, red",12,"1,234.50"\r\nPears,7,3.25\r\n\'=Plums,140,0.99\r\n',
  );
  watch.assertClean();
});

test('column guides can be corrected with the keyboard controls', async ({ page }) => {
  const watch = watchPage(page);
  await findTables(page);
  await page.getByText('Columns and edges').click();
  await page.getByRole('button', { name: 'Remove column guide 2' }).click();
  await expect(page.getByText('Table 1: 2 columns, 4 rows')).toBeVisible();
  await page.getByRole('button', { name: 'Add a column guide' }).click();
  await expect(page.getByText('Table 1: 3 columns, 4 rows')).toBeVisible();
  await page.getByRole('button', { name: 'Join row 1 with the row below' }).click();
  await expect(page.getByText('Table 1: 3 columns, 3 rows')).toBeVisible();
  watch.assertClean();
});

test('saves an Excel workbook', async ({ page }) => {
  const watch = watchPage(page);
  await findTables(page);
  await page.getByRole('radio', { name: 'Excel (.xlsx)' }).check({ force: true });
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download Excel workbook (1 sheet)' }).click(),
  );
  expect(saved.savedAs).toBe('stock.xlsx');
  expect(saved.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  watch.assertClean();
});
