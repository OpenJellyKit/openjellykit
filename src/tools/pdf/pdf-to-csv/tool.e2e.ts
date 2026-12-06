import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

type Rows = readonly (readonly string[])[];

const HEADINGS = ['Date', 'Ref', 'Description', 'Amount'];

/** Dates as printed, references with leading zeros, a cell with a comma, quotes and an é. */
const MARCH: Rows = [
  HEADINGS,
  ['03/04/2025', '00712', 'Office chairs, 4', '1,240.00'],
  ['11/04/2025', '00713', 'Refund', '-42.50'],
  ['19/04/2025', '00720', 'Café "Oak" desk, 2', '315.00'],
];

/** The same ledger continued on the next page, headings repeated. */
const APRIL: Rows = [
  HEADINGS,
  ['02/05/2025', '00731', 'Lamps', '88.00'],
  ['14/05/2025', '00744', 'Shelving', '1,015.40'],
  ['28/05/2025', '00750', 'Postage', '12.95'],
];

/** One ledger written as text at column positions, amounts right-aligned. */
function drawLedger(page: PDFPage, font: PDFFont, rows: Rows) {
  rows.forEach((row, r) => {
    const y = 730 - r * 16;
    page.drawText(row[0]!, { x: 72, y, size: 11, font });
    page.drawText(row[1]!, { x: 150, y, size: 11, font });
    page.drawText(row[2]!, { x: 215, y, size: 11, font });
    const amount = row[3]!;
    page.drawText(amount, { x: 470 - font.widthOfTextAtSize(amount, 11), y, size: 11, font });
  });
}

/** A PDF with one ledger on each page. */
async function ledgerPdf(...pages: Rows[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const rows of pages) {
    const page = pdf.addPage([595.28, 841.89]);
    page.drawText('Ledger', { x: 72, y: 770, size: 16, font });
    drawLedger(page, font, rows);
  }
  return Buffer.from(await pdf.save());
}

/** RFC 4180 rows: enough of a reader to check the file cell by cell. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else cell += ch;
  }
  return rows;
}

/** CRLF after every row and nowhere else, and exactly these cells. */
function expectCsv(text: string, rows: Rows) {
  expect(text.endsWith('\r\n')).toBe(true);
  expect(text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/u);
  expect(parseCsv(text)).toEqual(rows);
}

/** UTF-8 with no byte-order mark, then the text as {@link expectCsv} checks it. */
function expectCsvFile(bytes: Buffer, rows: Rows) {
  expect([...bytes.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
  expectCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes), rows);
}

async function findTables(page: Page, name: string, pdf: Buffer, summary: string) {
  await openTool(page, 'pdf/pdf-to-csv');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer: pdf });
  await page.getByRole('button', { name: 'Find tables' }).click({ timeout: 30_000 });
  await expect(page.getByText(summary)).toBeVisible({ timeout: 30_000 });
}

test('the page hands the host its preset value, not only the default', async ({ page }) => {
  // CSV is also the host's default, so the choice standing on CSV cannot tell the two apart.
  // A preset's values reach the host as the runtime's initialValues, which the page carries:
  // this route must carry output: csv, and the host's own page carries none.
  await openTool(page, 'pdf/pdf-to-csv');
  expect(await page.content()).toContain('\\"initialValues\\":{\\"output\\":\\"csv\\"}');
  await openTool(page, 'pdf/pdf-table-extractor');
  expect(await page.content()).not.toContain('initialValues');
});

test('one table saves as one CSV, cell for cell, with CSV already chosen', async ({ page }) => {
  const watch = watchPage(page);
  await findTables(page, 'march.pdf', await ledgerPdf(MARCH), 'Found 1 table on 1 of 1 page read.');
  // The save choice appears only once tables are found, and stands on CSV untouched.
  await expect(page.getByRole('radio', { name: 'CSV', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Excel (.xlsx)' })).not.toBeChecked();

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download CSV', exact: true }).click(),
  );
  expect(saved.savedAs).toBe('march.csv');
  expectCsvFile(saved.bytes, MARCH);
  // Quoted for its comma, its quotes doubled, the é written as UTF-8.
  expect(saved.bytes.toString('utf8')).toContain('\r\n19/04/2025,00720,"Café ""Oak"" desk, 2",');
  watch.assertClean();
});

test('two tables save as a zip of named CSV files, one per page', async ({ page }) => {
  const watch = watchPage(page);
  await findTables(
    page,
    'ledger.pdf',
    await ledgerPdf(MARCH, APRIL),
    'Found 2 tables on 2 of 2 pages read.',
  );
  await expect(page.getByRole('radio', { name: 'CSV', exact: true })).toBeChecked();

  const zip = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download 2 CSV files (.zip)' }).click(),
  );
  expect(zip.savedAs).toBe('ledger-tables.zip');
  const files = unzip(zip.bytes);
  // A ledger continued on the next page is not joined: each page's table is its own file.
  expect(Object.keys(files).sort()).toEqual([
    'ledger-page-1-table-1.csv',
    'ledger-page-2-table-1.csv',
  ]);
  expectCsv(files['ledger-page-1-table-1.csv']!, MARCH);
  expectCsv(files['ledger-page-2-table-1.csv']!, APRIL);

  // Each table also saves on its own.
  const one = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download ledger-page-1-table-1.csv' }).click(),
  );
  expect(one.savedAs).toBe('ledger-page-1-table-1.csv');
  expectCsvFile(one.bytes, MARCH);
  watch.assertClean();
});
