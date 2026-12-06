import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('adds a blank page after every page', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/insert-blank-pdf-pages');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(3, 300),
  });
  await expect(page.getByText('3 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Insert blank pages' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save slides-with-blanks.pdf', exact: true }).click(),
  );
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPages().map((item) => item.getWidth())).toEqual([300, 300, 310, 310, 320, 320]);
  watch.assertClean();
});
