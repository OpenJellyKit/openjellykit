import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts on Letter and puts an A4 page on Letter', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/resize-pdf-to-letter');
  await expect(page.getByLabel('Paper size', { exact: true })).toHaveValue('letter');

  const a4 = await PDFDocument.create();
  a4.addPage([595.28, 841.89]);
  a4.addPage([841.89, 595.28]);
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await a4.save()),
    },
  ]);
  await expect(page.getByText('2 pages', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resize pages' }).click();
  const result = page.getByRole('region', { name: 'Files (1)' });
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const saved = await savedFile(page, () =>
    result.getByRole('button', { name: 'Save report-resized.pdf', exact: true }).click(),
  );

  const pdf = await PDFDocument.load(saved.bytes);
  const size = pdf.getPage(0).getSize();
  expect(size.width).toBeCloseTo(612, 1);
  expect(size.height).toBeCloseTo(792, 1);
  // A landscape page lands on landscape Letter.
  const turned = pdf.getPage(1).getSize();
  expect(turned.width).toBeCloseTo(792, 1);
  expect(turned.height).toBeCloseTo(612, 1);
  watch.assertClean();
});
