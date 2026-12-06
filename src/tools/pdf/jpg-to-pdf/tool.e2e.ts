import { PDFDocument } from 'pdf-lib';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts on A4 for JPG files and embeds each photo unchanged on its own page', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/jpg-to-pdf');
  await expect(page.getByLabel('Page size')).toHaveValue('a4');
  await expect(page.getByLabel('Margins')).toHaveValue('5');
  const input = page.locator('input[type="file"]');
  const accept = (await input.getAttribute('accept')) ?? '';
  expect(accept).toContain('.jpg');
  expect(accept).not.toContain('.png');

  // A PNG on this page is refused in words, not added.
  await input.setInputFiles([{ name: 'chart.png', mimeType: 'image/png', buffer: makePng(8, 8) }]);
  await expect(page.getByText('chart.png was not added')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make PDF' })).toHaveCount(0);

  // A portrait and a landscape JPEG, drawn and encoded by the browser under test.
  const [tall, wide] = (
    await page.evaluate(async () => {
      const encode = async (width: number, height: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no 2d context');
        context.fillStyle = '#3366cc';
        context.fillRect(0, 0, width, height);
        const blob = await new Promise<Blob | null>((done) =>
          canvas.toBlob(done, 'image/jpeg', 0.9),
        );
        if (!blob) throw new Error('no JPEG encoder');
        return [...new Uint8Array(await blob.arrayBuffer())];
      };
      return [await encode(40, 60), await encode(90, 30)];
    })
  ).map((bytes) => Buffer.from(bytes));
  if (!tall || !wide) throw new Error('no JPEGs');
  await input.setInputFiles([
    { name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: tall },
    { name: 'whiteboard.jpg', mimeType: 'image/jpeg', buffer: wide },
  ]);
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Download images.pdf' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());

  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  const first = pdf.getPage(0).getSize();
  expect(first.width).toBeCloseTo(595.28, 1);
  expect(first.height).toBeCloseTo(841.89, 1);
  // The wide photo gets landscape A4.
  const second = pdf.getPage(1).getSize();
  expect(second.width).toBeCloseTo(841.89, 1);
  expect(second.height).toBeCloseTo(595.28, 1);
  // Each JPEG is carried byte for byte, not re-encoded.
  const bytes = Buffer.from(saved.bytes);
  expect(bytes.includes(tall)).toBe(true);
  expect(bytes.includes(wide)).toBe(true);
  watch.assertClean();
});
