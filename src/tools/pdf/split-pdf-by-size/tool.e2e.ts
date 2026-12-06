import { PDFDocument, PDFName } from 'pdf-lib';
import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

/** Eight pages of about 15 KB each. */
async function heavyPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < 8; index += 1) {
    const page = pdf.addPage([200, 200]);
    const filler = `% ${index} ${'x'.repeat(15_000)}\n`;
    page.node.set(PDFName.of('Contents'), pdf.context.register(pdf.context.stream(filler)));
  }
  return Buffer.from(await pdf.save());
}

test('splits into parts under the size chosen', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/split-pdf-by-size');
  await page.getByRole('group', { name: 'Unit' }).getByText('KB', { exact: true }).click();
  await page.getByLabel('Largest part').fill('40');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: await heavyPdf() });
  await expect(page.getByText('8 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Split by size' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click(),
  );
  const parts = unzip(file.bytes);
  expect(Object.keys(parts).sort()).toEqual([
    'big-part-1-of-4.pdf',
    'big-part-2-of-4.pdf',
    'big-part-3-of-4.pdf',
    'big-part-4-of-4.pdf',
  ]);
  watch.assertClean();
});
