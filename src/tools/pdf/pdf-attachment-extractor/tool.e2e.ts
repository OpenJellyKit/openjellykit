import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('saves a file attached to a PDF, byte for byte', async ({ page }) => {
  const watch = watchPage(page);
  const csv = 'id,name\n1,Zoë\n';
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await pdf.attach(new TextEncoder().encode(csv), 'data.csv', { mimeType: 'text/csv' });
  await openTool(page, 'pdf/pdf-attachment-extractor');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'invoice.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText('1 attached file')).toBeVisible();
  const download = page.getByRole('button', { name: 'Save invoice/data.csv', exact: true });
  await expect(download).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('data.csv');
  expect(saved.bytes.toString('utf8')).toBe(csv);
  watch.assertClean();
});
