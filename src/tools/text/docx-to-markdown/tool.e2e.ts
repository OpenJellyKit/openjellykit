import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function makeDocx(): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Release notes', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [new TextRun('Fixed '), new TextRun({ text: 'two', bold: true })],
          }),
          new Paragraph({ text: 'Faster start', bullet: { level: 0 } }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test('converts a Word document to Markdown', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/docx-to-markdown');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.docx', mimeType: DOCX, buffer: await makeDocx() });
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save notes.md', exact: true }).click(),
  );
  expect(saved.name).toBe('notes.md');
  expect(saved.bytes.toString('utf8')).toBe('# Release notes\n\nFixed **two**\n\n- Faster start\n');
  watch.assertClean();
});

test('explains that an old .doc file must be saved as .docx', async ({ page }) => {
  await openTool(page, 'text/docx-to-markdown');
  const legacy = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'old.docx', mimeType: DOCX, buffer: legacy });
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await expect(page.getByText(/older Word \.doc file/)).toBeVisible();
});
