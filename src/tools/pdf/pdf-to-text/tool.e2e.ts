import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function textPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const first = pdf.addPage([595.28, 841.89]);
  first.drawText('Quarterly results', { x: 72, y: 760, size: 20, font });
  first.drawText('Sales rose by four percent.', { x: 72, y: 720, size: 11, font });
  pdf.addPage([595.28, 841.89]).drawText('Second page text', { x: 72, y: 760, size: 11, font });
  return Buffer.from(await pdf.save());
}

test('extracts the text of every page into a .txt file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-to-text');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: await textPdf() });
  await page.getByRole('button', { name: 'Extract text' }).click();
  const download = page.getByRole('button', { name: 'Save report.txt', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  expect(saved.bytes.toString('utf8')).toBe(
    '--- Page 1 ---\nQuarterly results\nSales rose by four percent.\n\n--- Page 2 ---\nSecond page text\n',
  );
  watch.assertClean();
});
