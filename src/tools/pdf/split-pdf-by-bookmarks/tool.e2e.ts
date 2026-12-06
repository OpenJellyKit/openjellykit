import { PDFDocument, PDFHexString, PDFName, type PDFRef } from 'pdf-lib';
import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

/** Six pages with two top-level bookmarks, on pages 2 and 5. */
async function bookedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < 6; index += 1) pdf.addPage([100 + index, 200]);
  const { context, catalog } = pdf;
  const pages = pdf.getPages();
  const outlines = context.nextRef();
  const refs: PDFRef[] = [context.nextRef(), context.nextRef()];
  const entries = [
    { title: 'Methods', page: 1 },
    { title: 'Results: 2026', page: 4 },
  ];
  entries.forEach((entry, index) => {
    const item = context.obj({
      Title: PDFHexString.fromText(entry.title),
      Parent: outlines,
      Dest: [pages[entry.page]?.ref, PDFName.of('Fit')],
    });
    const next = refs[index + 1];
    if (next) item.set(PDFName.of('Next'), next);
    context.assign(refs[index] as PDFRef, item);
  });
  context.assign(
    outlines,
    context.obj({ Type: 'Outlines', First: refs[0], Last: refs[1], Count: 2 }),
  );
  catalog.set(PDFName.of('Outlines'), outlines);
  return Buffer.from(await pdf.save());
}

test('splits at each bookmark and names the files after them', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/split-pdf-by-bookmarks');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'paper.pdf', mimeType: 'application/pdf', buffer: await bookedPdf() });
  await expect(page.getByText('6 pages, 2 top-level bookmarks')).toBeVisible();
  await page.getByRole('button', { name: 'Split by bookmarks' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click(),
  );
  expect(Object.keys(unzip(file.bytes)).sort()).toEqual([
    '00 Before first bookmark.pdf',
    '01 Methods.pdf',
    '02 Results 2026.pdf',
  ]);
  watch.assertClean();
});
