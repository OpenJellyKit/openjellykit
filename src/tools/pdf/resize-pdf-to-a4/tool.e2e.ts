import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts on A4 and puts a Letter page on A4', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/resize-pdf-to-a4');
  await expect(page.getByLabel('Paper size', { exact: true })).toHaveValue('a4');

  const letter = await PDFDocument.create();
  letter.addPage([612, 792]);
  letter.addPage([792, 612]);
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'memo.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await letter.save()),
    },
  ]);
  await expect(page.getByText('2 pages', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resize pages' }).click();
  const result = page.getByRole('region', { name: 'Files (1)' });
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const saved = await savedFile(page, () =>
    result.getByRole('button', { name: 'Save memo-resized.pdf', exact: true }).click(),
  );

  const pdf = await PDFDocument.load(saved.bytes);
  const size = pdf.getPage(0).getSize();
  expect(size.width).toBeCloseTo(595.28, 1);
  expect(size.height).toBeCloseTo(841.89, 1);
  // A landscape page lands on landscape A4.
  const turned = pdf.getPage(1).getSize();
  expect(turned.width).toBeCloseTo(841.89, 1);
  expect(turned.height).toBeCloseTo(595.28, 1);
  watch.assertClean();
});
