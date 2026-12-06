import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

async function pdfWith(pages: string[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const text of pages)
    pdf.addPage([400, 300]).drawText(text, { x: 30, y: 200, size: 12, font });
  return Buffer.from(await pdf.save());
}

test('finds a word across several PDFs, with page numbers', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/search-multiple-pdfs');
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'lease.pdf',
      mimeType: 'application/pdf',
      buffer: await pdfWith(['The tenant pays rent monthly.', 'Late rent costs extra.']),
    },
    {
      name: 'memo.pdf',
      mimeType: 'application/pdf',
      buffer: await pdfWith(['Nothing relevant here.']),
    },
  ]);
  await expect(page.getByText('2 pages', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('1 page', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('textbox', { name: 'Find' }).fill('rent');
  await expect(page.getByText('2 matches in 1 of 2 PDFs')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('lease.pdf: 2 matches')).toBeVisible();
  await expect(page.getByText('Page 2: Late')).toBeVisible();
  watch.assertClean();
});
