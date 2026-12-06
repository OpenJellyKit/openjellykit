import { PDFDocument } from 'pdf-lib';
import { expect, makeHeic, openTool, savedFile, test, watchPage } from '@e2e/support';

test('combines landscape and rotated portrait HEIC photos into one ordered PDF', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/heic-to-pdf');

  await page.locator('input[type="file"]').setInputFiles([
    { name: 'wide.heic', mimeType: 'image/heic', buffer: makeHeic(64, 32) },
    { name: 'tall.heic', mimeType: 'image/heic', buffer: makeHeic(64, 32, { rotation: 90 }) },
  ]);

  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download images.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  const [first, second] = pdf.getPages();
  expect((first?.getWidth() ?? 0) > (first?.getHeight() ?? 0)).toBe(true);
  expect((second?.getWidth() ?? 0) < (second?.getHeight() ?? 0)).toBe(true);
  watch.assertClean();
});
