import { PDFDict, PDFDocument, PDFName, rgb } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

async function letterhead(): Promise<Buffer> {
  const document = await PDFDocument.create();
  document
    .addPage([595, 842])
    .drawRectangle({ x: 0, y: 780, width: 595, height: 62, color: rgb(0.1, 0.3, 0.6) });
  return Buffer.from(await document.save());
}

test('puts the letterhead on every page of the first file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-letterhead-overlay');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'letter.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 600) },
    { name: 'head.pdf', mimeType: 'application/pdf', buffer: await letterhead() },
  ]);
  await page.getByRole('button', { name: 'Apply letterhead' }).click();
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('letter-letterhead.pdf', { timeout: 30_000 });
  const saved = await savedFile(page, () =>
    result.getByRole('button', { name: 'Download letter-letterhead.pdf' }).click(),
  );
  const document = await PDFDocument.load(saved.bytes);
  expect(document.getPages().map((p) => p.getWidth())).toEqual([600, 610, 620]);
  for (const p of document.getPages()) {
    const xobjects = p.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    expect(xobjects?.keys().length).toBe(1);
  }
  watch.assertClean();
});

test('says so when the letterhead page is blank', async ({ page }) => {
  await openTool(page, 'pdf/pdf-letterhead-overlay');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'letter.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 600) },
    { name: 'blank.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 595) },
  ]);
  await page.getByRole('button', { name: 'Apply letterhead' }).click();
  await expect(page.getByText('The first page of blank.pdf is blank.').first()).toBeVisible({
    timeout: 30_000,
  });
});
