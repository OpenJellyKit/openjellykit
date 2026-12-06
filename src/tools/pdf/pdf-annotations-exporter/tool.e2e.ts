import {
  type PDFArray,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** A page with one sentence, a highlight over its first two words and a sticky note. */
async function reviewedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([400, 300]);
  page.drawText('Quarterly revenue grew strongly this year.', { x: 40, y: 200, size: 12, font });
  const width = font.widthOfTextAtSize('Quarterly revenue', 12);
  const [x1, x2, y1, y2] = [40, 40 + width, 196, 212];
  const highlight = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Highlight',
    Rect: [x1, y1, x2, y2],
    QuadPoints: [x1, y2, x2, y2, x1, y1, x2, y1],
    C: [1, 1, 0],
    Contents: PDFHexString.fromText('Check the figure — source?'),
    T: PDFString.of('Ana'),
    M: PDFString.of("D:20240115103000+01'00'"),
  });
  const note = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [300, 100, 320, 120],
    Contents: PDFHexString.fromText('Looks good otherwise'),
  });
  const annots = pdf.context.obj([pdf.context.register(highlight), pdf.context.register(note)]);
  page.node.set(PDFName.of('Annots'), annots as PDFArray);
  return Buffer.from(await pdf.save());
}

test('exports the highlighted words and the comments as Markdown', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-annotations-exporter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'review.pdf',
    mimeType: 'application/pdf',
    buffer: await reviewedPdf(),
  });
  await page.getByRole('button', { name: 'Export annotations' }).click();
  const download = page.getByRole('button', { name: 'Save review-annotations.md', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const text = new TextDecoder().decode(saved.bytes);
  expect(text).toContain('- **Highlight** by Ana, 2024-01-15 10:30 +01:00');
  expect(text).toContain('> Quarterly revenue');
  expect(text).toContain('Check the figure — source?');
  expect(text).toContain('- **Note**');
  expect(text).toContain('Looks good otherwise');
  watch.assertClean();
});
