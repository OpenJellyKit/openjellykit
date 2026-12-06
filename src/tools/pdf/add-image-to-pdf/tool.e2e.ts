import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { expect, makePdf, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('places the image on the pages chosen', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/add-image-to-pdf');
  await page.getByLabel('Pages').fill('2');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'letter.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 300) },
    { name: 'logo.png', mimeType: 'image/png', buffer: makePng(40, 20, { alpha: true }) },
  ]);
  await page.getByRole('button', { name: 'Place image' }).click();
  const download = page.getByRole('button', { name: 'Download letter-with-image.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  const images = pdf.getPages().map((each) => {
    const xobjects = each.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    return xobjects ? xobjects.keys().length : 0;
  });
  expect(images).toEqual([0, 1, 0]);
  watch.assertClean();
});

test('asks for a PDF and an image when given two images', async ({ page }) => {
  await openTool(page, 'pdf/add-image-to-pdf');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: makePng(4, 4) },
    { name: 'b.png', mimeType: 'image/png', buffer: makePng(4, 4) },
  ]);
  await page.getByRole('button', { name: 'Place image' }).click();
  await expect(page.getByText('Add one PDF and one image.').first()).toBeVisible();
});
