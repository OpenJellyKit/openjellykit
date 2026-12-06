import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('draws a Cyrillic watermark as an image in this browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/watermark-pdf');
  await page.getByRole('textbox', { name: 'Watermark text' }).fill('ЧЕРНОВИК draft');
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'plan.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 300) },
    ]);
  await expect(page.getByText('2 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Watermark', exact: true }).click();
  const download = page.getByRole('button', { name: 'Save plan-watermarked.pdf', exact: true });
  await expect(download).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  expect(await pdfPageWidths(saved.bytes)).toEqual([300, 310]);
  const document = await PDFDocument.load(saved.bytes);
  const images = document.context
    .enumerateIndirectObjects()
    .filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    );
  // The Cyrillic run became an image (with its transparency mask); "draft" stays text.
  expect(images.length).toBeGreaterThan(0);
  watch.assertClean();
});
