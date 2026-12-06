import { PDFDocument, PDFName, PDFRawStream, rgb, StandardFonts } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function textPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  document.addPage([300, 200]).drawText('Confidential', { x: 20, y: 100, size: 24, font });
  document
    .addPage([200, 300])
    .drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: rgb(1, 0, 0) });
  return Buffer.from(await document.save());
}

test('flattens every page into one JPEG at the original size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/rasterize-pdf');
  await page.getByRole('combobox', { name: 'Resolution' }).selectOption('100');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'memo.pdf', mimeType: 'application/pdf', buffer: await textPdf() });
  await page.getByRole('button', { name: 'Flatten to images' }).click();
  const download = page.getByRole('button', { name: 'Save memo-flattened.pdf', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const document = await PDFDocument.load(saved.bytes);
  expect(document.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
    [300, 200],
    [200, 300],
  ]);
  const images = document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    );
  expect(images.map((image) => String(image.dict.get(PDFName.of('Filter'))))).toEqual([
    '/DCTDecode',
    '/DCTDecode',
  ]);
  // No font is left: the text is part of the picture.
  const fonts = document.context
    .enumerateIndirectObjects()
    .filter(([, object]) => String(object).includes('/Type /Font'));
  expect(fonts).toHaveLength(0);
  watch.assertClean();
});

test('refuses a file that is not a PDF, in words', async ({ page }) => {
  await openTool(page, 'pdf/rasterize-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not a pdf at all'),
  });
  await page.getByRole('button', { name: 'Flatten to images' }).click();
  await expect(page.getByText(/could not be read/i).first()).toBeVisible({ timeout: 30_000 });
});
