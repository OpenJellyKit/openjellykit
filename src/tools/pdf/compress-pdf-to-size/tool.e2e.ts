import { zlibSync } from 'fflate';
import { PDFDocument, PDFName } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** Photo-like pixels: gradients, ripples and grain, which compress poorly losslessly. */
function photo(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 3);
  let state = 99;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const grain = ((state >>> 25) & 31) - 16;
      const at = (y * width + x) * 3;
      const wave = Math.sin(x / 13) * Math.cos(y / 17) * 40;
      data[at] = Math.max(0, Math.min(255, 120 + (x / width) * 90 + wave + grain));
      data[at + 1] = Math.max(0, Math.min(255, 100 + (y / height) * 80 + grain));
      data[at + 2] = Math.max(0, Math.min(255, 160 - wave + grain));
    }
  }
  return data;
}

/** Two pages, each with a 1600 x 1200 photo printed 6 inches wide: about 4 MB. */
async function photoPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  for (let page = 0; page < 2; page += 1) {
    const image = document.context.register(
      document.context.stream(zlibSync(photo(1600, 1200), { level: 6 }), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 1600,
        Height: 1200,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
      }),
    );
    const node = document.addPage([612, 792]).node;
    node.setXObject(PDFName.of('Photo'), image);
    node.addContentStream(
      document.context.register(document.context.stream('q 432 0 0 324 90 300 cm /Photo Do Q')),
    );
  }
  return Buffer.from(await document.save());
}

async function choose(page: Parameters<typeof openTool>[0], file: Buffer) {
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'photos.pdf', mimeType: 'application/pdf', buffer: file });
  await expect(page.getByText(/^photos\.pdf/)).toBeVisible();
}

test('brings a photo PDF under a target it can reach, and the file is a valid PDF under it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const watch = watchPage(page);
  const input = await photoPdf();
  expect(input.length).toBeGreaterThan(1024 * 1024);
  await openTool(page, 'pdf/compress-pdf-to-size');
  await choose(page, input);
  await page.getByRole('button', { name: '500 KB' }).click();
  await expect(page.getByText('Target: 500 KB (512,000 bytes).')).toBeVisible();
  await page.getByRole('button', { name: 'Compress to target' }).click();

  await expect(page.getByText(/^Fits: .* under the 500 KB target/)).toBeVisible({
    timeout: 90_000,
  });
  await expect(
    page.getByRole('region', { name: 'Which pages carry the image data' }),
  ).toBeVisible();
  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: /^Download \(/ }).click(),
  );
  expect(pdf.name).toBe('photos-under-500KB.pdf');
  expect(pdf.bytes.length).toBeLessThanOrEqual(500 * 1024);
  expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(2);
  watch.assertClean();
});

test('says in words when a target is out of reach, and offers the smallest file as over it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const watch = watchPage(page);
  const input = await photoPdf();
  await openTool(page, 'pdf/compress-pdf-to-size');
  await choose(page, input);
  await page.getByRole('textbox', { name: 'Target size' }).fill('2');
  await expect(
    page.getByRole('switch', { name: /Allow turning pages into pictures/ }),
  ).not.toBeChecked();
  await page.getByRole('button', { name: 'Compress to target' }).click();

  await expect(
    page.getByText(/^Target not reached: the smallest this tool could make is/),
  ).toBeVisible({
    timeout: 120_000,
  });
  await expect(
    page.getByText(/allow turning pages into pictures above and run again/),
  ).toBeVisible();
  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: /^Download anyway \(.*over the target\)$/ }).click(),
  );
  expect(pdf.name).toBe('photos-smallest.pdf');
  expect(pdf.bytes.length).toBeGreaterThan(2 * 1024);
  expect(pdf.bytes.length).toBeLessThan(input.length);
  expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(2);
  watch.assertClean();
});

test('turns pages into pictures only when allowed, and warns about what is lost', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/compress-pdf-to-size');
  await choose(page, await photoPdf());
  await page.getByRole('textbox', { name: 'Target size' }).fill('1');
  await page.getByRole('switch', { name: /Allow turning pages into pictures/ }).check();
  await expect(
    page.getByText(/^Pictures are allowed: only if no image setting fits/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Compress to target' }).click();

  await expect(page.getByText(/^Target not reached/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/^Pages as pictures were tried too/)).toBeVisible();
  watch.assertClean();
});
