import { PDFDocument, degrees } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('lists each page with its paper name and boxes', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  pdf.addPage([595.28, 841.89]);
  const letter = pdf.addPage([612, 792]);
  letter.setRotation(degrees(90));
  letter.setTrimBox(18, 18, 576, 756);
  await openTool(page, 'pdf/pdf-page-dimensions');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'mixed.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText('2 pages in 2 different sizes')).toBeVisible({ timeout: 30_000 });
  const rows = page.getByRole('row');
  await expect(rows.filter({ hasText: '210 × 297' }).first()).toContainText('A4');
  await expect(rows.filter({ hasText: '792 × 612' }).first()).toContainText('Landscape');
  await expect(rows.filter({ hasText: '576 × 756' })).toHaveCount(1);
  watch.assertClean();
});
