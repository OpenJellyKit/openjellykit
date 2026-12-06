import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('counts the words on every page', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf
    .addPage()
    .drawText('The quick brown fox jumps over the lazy dog.', { x: 50, y: 700, size: 12, font });
  pdf.addPage().drawText('Three more words', { x: 50, y: 700, size: 12, font });
  await openTool(page, 'pdf/pdf-word-counter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fox.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText('12 words on 2 pages')).toBeVisible({ timeout: 30_000 });
  watch.assertClean();
});
