import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('lists the fonts of a dropped PDF', async ({ page }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  doc.addPage().drawText('Hello', { font });
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-font-inspector');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await expect(
    page.getByText('1 font, all embedded or built into every reader.').first(),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Times-Roman' })).toBeVisible();
  watch.assertClean();
});
