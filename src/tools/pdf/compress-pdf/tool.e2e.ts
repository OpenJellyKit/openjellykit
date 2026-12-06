import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

/** The filters of every image stream in a PDF. */
async function imageFilters(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  return document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    )
    .map((stream) => String(stream.dict.get(PDFName.of('Filter'))));
}

test('compresses the sample with the browser codec and the file checks out', async ({ page }) => {
  test.setTimeout(90_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/compress-pdf');
  await page.getByRole('button', { name: 'Try a sample PDF' }).click();
  await expect(page.getByText(/sample-site-survey\.pdf/)).toBeVisible();
  await page.getByRole('button', { name: 'Compress', exact: true }).click();

  await expect(page.getByText(/% smaller: .* saved\./)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('1, of which 1 reduced in size')).toBeVisible();
  await expect(page.getByText('2 pages, reopened and counted')).toBeVisible();

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+-compressed\.pdf, / }).click(),
  );
  expect(pdf.name).toBe('sample-site-survey-compressed.pdf');
  const document = await PDFDocument.load(pdf.bytes);
  expect(document.getPageCount()).toBe(2);
  expect(pdf.bytes.length).toBeLessThan(200_000);
  expect(await imageFilters(pdf.bytes)).toEqual(['/DCTDecode']);
  watch.assertClean();
});

test('keeps a PDF that is already compact, and says so', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compress-pdf');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'tiny.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) });
  await page.getByRole('combobox', { name: 'Compression' }).selectOption('lossless');
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.getByText(/^This PDF is already compact/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);
  watch.assertClean();
});

test('flattens pages to pictures when asked, and says what is lost', async ({ page }) => {
  test.setTimeout(90_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/compress-pdf');
  await page.getByRole('button', { name: 'Try a sample PDF' }).click();
  await expect(page.getByText(/sample-site-survey\.pdf/)).toBeVisible();
  await page.getByText('Flatten pages', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Flatten pages' })).toBeChecked();
  await expect(page.getByText(/^Last resort: every page is redrawn/)).toBeVisible();
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.getByText(/no longer be selected or searched/)).toBeVisible({
    timeout: 60_000,
  });

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+-compressed\.pdf, / }).click(),
  );
  const document = await PDFDocument.load(pdf.bytes);
  expect(document.getPageCount()).toBe(2);
  expect(await imageFilters(pdf.bytes)).toEqual(['/DCTDecode', '/DCTDecode']);
  watch.assertClean();
});

test('refuses an encrypted PDF in plain words', async ({ page }) => {
  const watch = watchPage(page);
  const document = await PDFDocument.create();
  document.addPage([100, 100]);
  document.context.trailerInfo.Encrypt = document.context.register(
    document.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
  );
  await openTool(page, 'pdf/compress-pdf');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'locked.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await document.save()),
    });
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.getByText('This PDF is encrypted.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Remove the password or the restrictions first/)).toBeVisible();
  watch.assertClean();
});
