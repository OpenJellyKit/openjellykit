import { PDFDocument } from 'pdf-lib';
import { expect, makeHeic, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('puts each image on its own page, in order', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/images-to-pdf');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: makePng(60, 30) },
    { name: 'tall.png', mimeType: 'image/png', buffer: makePng(30, 60) },
  ]);
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download images.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  // Orientation follows each image: the wide one gets a landscape page.
  const [first, second] = pdf.getPages();
  expect((first?.getWidth() ?? 0) > (first?.getHeight() ?? 0)).toBe(true);
  expect((second?.getWidth() ?? 0) < (second?.getHeight() ?? 0)).toBe(true);
  watch.assertClean();
});

test('combines a HEIC photo and a PNG into one PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/images-to-pdf');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'iphone.heic', mimeType: 'image/heic', buffer: makeHeic(64, 32, { rotation: 90 }) },
    { name: 'diagram.png', mimeType: 'image/png', buffer: makePng(60, 30) },
  ]);
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download images.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  const [first, second] = pdf.getPages();
  // First image is 64x32 rotated 90 degrees -> upright 32x64 (portrait).
  expect((first?.getWidth() ?? 0) < (first?.getHeight() ?? 0)).toBe(true);
  expect((second?.getWidth() ?? 0) > (second?.getHeight() ?? 0)).toBe(true);
  watch.assertClean();
});
