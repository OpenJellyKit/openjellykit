import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

const IMAGE = PDFName.of('Image');

/** How many images each page of a PDF draws from its resources. */
async function imagesPerPage(data: Uint8Array): Promise<number[]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => {
    const xObjects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    return (xObjects?.values() ?? []).filter((ref) => {
      const object = pdf.context.lookup(ref);
      return object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === IMAGE;
    }).length;
  });
}

test('numbers every page, drawing other scripts with the browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/add-pdf-page-numbers');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'thesis.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(3, 300),
  });
  await expect(page.getByText('3 pages')).toBeVisible();
  await page.getByRole('textbox', { name: 'Format' }).fill('第 {n} 页');
  await page.getByRole('button', { name: 'Add page numbers' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save thesis-numbered.pdf', exact: true }).click(),
  );
  expect((await PDFDocument.load(saved.bytes)).getPageCount()).toBe(3);
  expect(await imagesPerPage(saved.bytes)).toEqual([2, 2, 2]);
  watch.assertClean();
});
