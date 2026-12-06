import { PDFDocument } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('breaks a PDF down by kind in the background', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  for (let index = 0; index < 3; index += 1) pdf.addPage().drawText(`Page ${index + 1}`);
  await pdf.attach(new Uint8Array(40_000).fill(7), 'data.bin', {
    mimeType: 'application/octet-stream',
  });
  await openTool(page, 'pdf/pdf-size-analyzer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText(/in all\. Largest share: /)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Page content' }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Attached files' }).first()).toBeVisible();
  watch.assertClean();
});
