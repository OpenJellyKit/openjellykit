import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function makeDocx(): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Minutes', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [new TextRun('Agreed: '), new TextRun({ text: 'ship it', bold: true })],
          }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

test('converts a Word document to a PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/docx-to-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'minutes.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await makeDocx(),
  });
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  const download = page.getByRole('button', { name: 'Save minutes.pdf', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getTitle()).toBe('Minutes');
  watch.assertClean();
});

test('names a file that is not a Word document', async ({ page }) => {
  await openTool(page, 'pdf/docx-to-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from('not a zip'),
  });
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  await expect(page.getByText('fake.docx is not a Word document (.docx).').first()).toBeVisible({
    timeout: 15_000,
  });
});
