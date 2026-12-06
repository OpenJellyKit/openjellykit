import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('combines a PDF and an image in the order arranged by keyboard', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/combine-pdf-and-images');
  // makePdf: page n is n * 10 points wide and 200 tall.
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'two.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
    { name: 'chart.png', mimeType: 'image/png', buffer: makePng(40, 30) },
  ]);
  await expect(page.getByText('PDF, 2 pages')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('PNG, 40 × 30 px')).toBeVisible();

  // Move the image to the front with the keyboard alone.
  const moveUp = page.getByRole('button', { name: 'Move chart.png up' });
  await moveUp.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Move two.pdf up' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Move chart.png up' })).toBeDisabled();

  await page.getByRole('button', { name: 'Combine into one PDF' }).click();
  const download = page.getByRole('button', { name: 'Download chart-combined.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(3);
  // The image comes first, on the size of the first PDF page after it, turned for a wide image;
  // the PDF's pages follow unchanged.
  expect(pdf.getPages().map((each) => [each.getWidth(), each.getHeight()])).toEqual([
    [200, 10],
    [10, 200],
    [20, 200],
  ]);
  watch.assertClean();
});
