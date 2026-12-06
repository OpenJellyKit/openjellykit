import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

function makeCsv(): string {
  const lines = ['Date;Description;Amount'];
  for (let row = 1; row <= 60; row += 1) {
    lines.push(
      `2026-01-${String((row % 28) + 1).padStart(2, '0')};"Payment ${row}, ref ${row}";${row}.50`,
    );
  }
  return lines.join('\r\n');
}

test('prints a 60-row CSV over more than one page', async ({ page, hasTouch }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/csv-to-pdf');
  // The preset's starting values: shaded rows, and a drop zone for text tables only.
  await expect(page.getByRole('switch', { name: 'Shade alternate rows' })).toBeChecked();
  const input = page.locator('input[type="file"]');
  await expect(input).toHaveAttribute('accept', /\.csv/);
  await expect(input).not.toHaveAttribute('accept', /\.xlsx/);
  if (!hasTouch) await expect(page.getByText('CSV or TSV, or click to choose')).toBeVisible();
  await input.setInputFiles({
    name: 'statement.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(makeCsv()),
  });
  await expect(page.getByText('CSV file: 61 rows')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('dd', { hasText: /^Semicolon$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download PDF' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  watch.assertClean();
});
