import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('turns every page into a picture at the original size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-scan-effect');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'form.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(2, 300),
  });
  await page.getByRole('button', { name: 'Make it look scanned' }).click();
  const download = page.getByRole('button', { name: 'Save form-scanned.pdf', exact: true });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const saved = await savedFile(page, () => download.click());
  const original = await PDFDocument.load(await makePdf(2, 300));
  const scanned = await PDFDocument.load(saved.bytes);
  expect(scanned.getPageCount()).toBe(2);
  expect(scanned.getPage(0).getSize()).toEqual(original.getPage(0).getSize());
  watch.assertClean();
});
