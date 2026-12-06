import { PDFDocument, rgb } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('crops a page to its content', async ({ page }) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]).drawRectangle({
    x: 50,
    y: 50,
    width: 100,
    height: 50,
    color: rgb(0, 0, 0),
  });
  const watch = watchPage(page);
  await openTool(page, 'pdf/crop-pdf');
  await page.getByRole('group', { name: 'Unit' }).getByText('pt', { exact: true }).click();
  await page.getByLabel('Space to keep around the content').fill('0');
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'box.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) },
    ]);
  await expect(page.getByText('1 page', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Crop', exact: true }).click();
  const files = page.getByRole('region', { name: 'Files (1)' });
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const saved = await savedFile(page, () =>
    files.getByRole('button', { name: 'Save box-cropped.pdf', exact: true }).click(),
  );
  const crop = (await PDFDocument.load(saved.bytes)).getPage(0).getCropBox();
  expect(crop.x).toBeCloseTo(50, 0);
  expect(crop.y).toBeCloseTo(50, 0);
  expect(crop.width).toBeCloseTo(100, 0);
  expect(crop.height).toBeCloseTo(50, 0);
  watch.assertClean();
});
