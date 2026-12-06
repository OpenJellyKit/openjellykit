import { PDFDocument, PDFName } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports the color space of an image in a dropped PDF', async ({ page }) => {
  const doc = await PDFDocument.create();
  const pdfPage = doc.addPage();
  const image = doc.context.register(
    doc.context.stream(new Uint8Array(1), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceGray',
    }),
  );
  pdfPage.node.setXObject(PDFName.of('Im0'), image);
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-color-space-inspector');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await expect(page.getByText('1 image; color spaces found: Gray.').first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'DeviceGray' })).toBeVisible();
  watch.assertClean();
});
