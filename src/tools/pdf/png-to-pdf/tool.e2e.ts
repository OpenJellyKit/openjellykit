import { PDFDocument } from 'pdf-lib';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts on A4 for PNG files and keeps transparency, without JPEG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/png-to-pdf');
  await expect(page.getByLabel('Page size')).toHaveValue('a4');
  await expect(page.getByLabel('Margins')).toHaveValue('5');
  const input = page.locator('input[type="file"]');
  const accept = (await input.getAttribute('accept')) ?? '';
  expect(accept).toContain('.png');
  expect(accept).not.toContain('.jpg');

  // A JPG on this page is refused in words, not added.
  await input.setInputFiles([
    { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
  ]);
  await expect(page.getByText('photo.jpg was not added')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make PDF' })).toHaveCount(0);

  // A wide screenshot-like PNG whose right half is transparent, and a tall diagram.
  await input.setInputFiles([
    { name: 'screenshot.png', mimeType: 'image/png', buffer: makePng(80, 40, { alpha: true }) },
    { name: 'diagram.png', mimeType: 'image/png', buffer: makePng(30, 60) },
  ]);
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download images.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());

  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  // A wide image gets landscape A4, a tall one portrait A4.
  const first = pdf.getPage(0).getSize();
  expect(first.width).toBeCloseTo(841.89, 1);
  expect(first.height).toBeCloseTo(595.28, 1);
  const second = pdf.getPage(1).getSize();
  expect(second.width).toBeCloseTo(595.28, 1);
  expect(second.height).toBeCloseTo(841.89, 1);
  const text = saved.bytes.toString('latin1');
  expect(text).toContain('/SMask');
  expect(text).not.toContain('/DCTDecode');
  watch.assertClean();
});
