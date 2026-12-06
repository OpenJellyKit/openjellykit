import { PDFDocument } from 'pdf-lib';
import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('saves an embedded image at its own size', async ({ page }) => {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(makePng(40, 30));
  // Drawn at a different size on the page: the file must keep the stored 40 × 30.
  doc.addPage().drawImage(image, { x: 10, y: 10, width: 200, height: 150 });
  const watch = watchPage(page);
  await openTool(page, 'pdf/extract-pdf-images');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photos.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await page.getByRole('button', { name: 'Extract images' }).click();
  const download = page.getByRole('button', { name: 'Save photos-p01-01-40x30.png', exact: true });
  await expect(download).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  expect(pngSize(Buffer.from(saved.bytes))).toEqual({ width: 40, height: 30 });
  watch.assertClean();
});

test('says so when a PDF has no images', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const watch = watchPage(page);
  await openTool(page, 'pdf/extract-pdf-images');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'empty.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await page.getByRole('button', { name: 'Extract images' }).click();
  await expect(page.getByText('This PDF has no embedded images to extract.').first()).toBeVisible();
  watch.assertClean();
});
