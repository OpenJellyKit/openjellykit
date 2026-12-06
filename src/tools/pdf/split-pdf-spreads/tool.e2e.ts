import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('cuts each wide page into its left and right halves', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/split-pdf-spreads');
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'scan.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 300) },
    ]);
  await expect(page.getByText('2 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Split spreads' }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const files = page.getByRole('region', { name: 'Files (1)' });
  const saved = await savedFile(page, () =>
    files.getByRole('button', { name: 'Save scan-pages.pdf', exact: true }).click(),
  );
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPages().map((each) => [each.getCropBox().x, each.getCropBox().width])).toEqual([
    [0, 150],
    [150, 150],
    [0, 155],
    [155, 155],
  ]);
  watch.assertClean();
});
