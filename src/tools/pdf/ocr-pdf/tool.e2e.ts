import { createRequire } from 'node:module';
import path from 'node:path';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** The text pdf.js reads from every page, joined: the reader the site itself uses, in Node. */
async function pdfText(bytes: Uint8Array): Promise<string> {
  // eslint-disable-next-line no-restricted-syntax -- the test reads the saved file in Node, not in the page.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fonts = path.join(
    path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
    'standard_fonts',
    path.sep,
  );
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    standardFontDataUrl: fonts,
  }).promise;
  try {
    const parts: string[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const content = await (await pdf.getPage(number)).getTextContent();
      for (const item of content.items) if ('str' in item) parts.push(item.str);
    }
    return parts.join(' ');
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** The raw bytes of every image in a PDF, still encoded. */
async function imageStreams(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  return document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    )
    .map((stream) => Buffer.from(stream.contents).toString('base64'));
}

test('makes a scanned page searchable, and the saved file holds its words', async ({ page }) => {
  // Recognition runs in every browser project on a shared machine: give it room.
  test.setTimeout(300_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/ocr-pdf');

  // A scan: large black type on white, drawn in the browser and kept only as a picture.
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 750;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    context.font = '64px Arial, Helvetica, sans-serif';
    context.fillText('Harbour Street', 80, 220);
    context.fillText('Invoice 20417', 80, 360);
    context.fillText('Total due 385', 80, 500);
    return canvas.toDataURL('image/png');
  });
  const scan = await PDFDocument.create();
  const picture = await scan.embedPng(Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'));
  scan.addPage([288, 216]).drawImage(picture, { x: 0, y: 0, width: 288, height: 216 });
  const original = await scan.save();
  expect(await pdfText(original)).toBe('');

  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'scan.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(original),
    });
  await expect(page.getByText('scan.pdf', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Make searchable' }).click();

  await expect(page.getByText(/^Made 1 page searchable with \d+ recognised words\.$/)).toBeVisible({
    timeout: 240_000,
  });
  const saved = await savedFile(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(saved.name).toBe('scan-searchable.pdf');

  const text = await pdfText(saved.bytes);
  for (const word of ['Harbour', 'Street', 'Invoice', '20417', 'Total', '385']) {
    expect(text).toContain(word);
  }
  // The page picture is untouched, byte for byte, and the page keeps its size.
  expect(await imageStreams(saved.bytes)).toEqual(await imageStreams(original));
  const result = await PDFDocument.load(saved.bytes);
  expect(result.getPage(0).getSize()).toEqual({ width: 288, height: 216 });
  watch.assertClean();
});

test('says so when every page already has text', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/ocr-pdf');
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  document
    .addPage([300, 200])
    .drawText('Minutes of the annual general meeting', { x: 20, y: 100, size: 12, font });
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'typed.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await document.save()),
    });
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(
    page.getByText('Every page of this PDF already has text, so there is nothing to recognise.'),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);
  watch.assertClean();
});

test('offers a sample scan to try', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/ocr-pdf');
  await page.getByRole('button', { name: 'Try a sample scan' }).click();
  await expect(page.getByText(/^sample-scanned-minutes\.pdf \(\d+/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  watch.assertClean();
});

test('shows which page is being read, and cancelling stops the work and frees the document', async ({
  page,
}) => {
  test.setTimeout(480_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/ocr-pdf');
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    context.font = '40px Arial, Helvetica, sans-serif';
    for (let row = 0; row < 30; row += 1)
      context.fillText(`Line ${row} of the ledger`, 80, 80 + row * 50);
    return canvas.toDataURL('image/png');
  });
  const scan = await PDFDocument.create();
  const picture = await scan.embedPng(Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'));
  for (let index = 0; index < 3; index += 1) {
    scan.addPage([612, 792]).drawImage(picture, { x: 0, y: 0, width: 612, height: 792 });
  }
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'ledger.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await scan.save()),
    });
  // The engines (pdf.js, the recogniser) run from /vendor/; the tool's own worker is the other.
  const toolWorkers = () =>
    page.workers().filter((worker) => !worker.url().includes('/vendor/')).length;

  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByText(/^Reading page 1 \(1 of 3 to read\)/)).toBeVisible({
    timeout: 180_000,
  });
  // The file is open in the tool's worker while its pages are read.
  expect(toolWorkers()).toBe(1);
  await page.getByRole('button', { name: 'Cancel' }).click();

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  // The worker holding the document is stopped, so its memory is freed.
  await expect.poll(toolWorkers, { timeout: 10_000 }).toBe(0);
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);

  // After a cancel, a fresh worker starts and the next run finishes.
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByText(/^Made 3 pages searchable with \d+ recognised words\.$/)).toBeVisible(
    { timeout: 200_000 },
  );
  await expect(page.getByRole('button', { name: 'Download' })).toBeVisible();
  watch.assertClean();
});
