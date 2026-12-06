import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';
import { buildTiff } from './tiff-fixture';

test('converts each page of a multi-page TIFF and names the page it cannot read', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/tiff-to-png');
  const tiff = buildTiff([
    {
      width: 2,
      height: 2,
      bitsPerSample: [8, 8, 8],
      photometric: 2,
      strips: [new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])],
    },
    {
      width: 2,
      height: 2,
      bitsPerSample: [8, 8, 8],
      photometric: 2,
      compression: 34661,
      strips: [new Uint8Array(8)],
    },
    { width: 3, height: 1, bitsPerSample: [8], photometric: 1, strips: [new Uint8Array(3)] },
  ]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'scan.tif', mimeType: 'image/tiff', buffer: Buffer.from(tiff) });
  await expect(
    page.getByText(
      '3 pages. Page 2 cannot be converted: it uses JBIG compression, which this tool cannot decode.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Convert' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click(),
  );
  const names = Object.keys(unzip(file.bytes)).sort();
  expect(names).toEqual(['scan-page-1.png', 'scan-page-3.png']);
  watch.assertClean();
});

test('saves the other pages when one turns out damaged, with a note naming it', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/tiff-to-png');
  const grey = (strip: Uint8Array, compression = 1) => ({
    width: 3,
    height: 1,
    bitsPerSample: [8],
    photometric: 1,
    compression,
    strips: [strip],
  });
  // Page 2 says LZW, but its data is not an LZW stream: that shows only when it is decoded.
  const tiff = buildTiff([
    grey(new Uint8Array([0, 128, 255])),
    grey(new Uint8Array([0x80, 0x7f, 0xff, 0xff, 0xff]), 5),
    grey(new Uint8Array([255, 128, 0])),
  ]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'fax.tif', mimeType: 'image/tiff', buffer: Buffer.from(tiff) });
  await expect(page.getByText('3 pages', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Convert' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click(),
  );
  const entries = unzip(file.bytes);
  expect(Object.keys(entries).sort()).toEqual([
    'fax-page-1.png',
    'fax-page-3.png',
    'fax-pages-not-converted.txt',
  ]);
  expect(entries['fax-pages-not-converted.txt']).toContain(
    'Page 2 could not be decoded: its image data is damaged or cut short.',
  );
  watch.assertClean();
});

test('decodes a JPEG-compressed TIFF page made by this browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/tiff-to-png');
  // A 16 × 8 JPEG, red on the left and blue on the right, wrapped as the one strip of a TIFF.
  const jpeg = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 8;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 8, 8);
    context.fillStyle = '#0000ff';
    context.fillRect(8, 0, 8, 8);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.95),
    );
    if (!blob) throw new Error('no JPEG');
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  const tiff = buildTiff([
    {
      width: 16,
      height: 8,
      bitsPerSample: [8, 8, 8],
      photometric: 6,
      compression: 7,
      strips: [new Uint8Array(jpeg)],
    },
  ]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.tiff', mimeType: 'image/tiff', buffer: Buffer.from(tiff) });
  await expect(page.getByText('16 × 8 px')).toBeVisible();
  await page.getByRole('button', { name: 'Convert' }).click();
  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo.png', exact: true }).click(),
  );
  const { decode } = await import('fast-png');
  const image = decode(png.bytes);
  expect([image.width, image.height]).toEqual([16, 8]);
  const at = (x: number, y: number) => {
    const i = (y * image.width + x) * image.channels;
    return [image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0];
  };
  const [r1, g1, b1] = at(2, 4);
  const [r2, g2, b2] = at(13, 4);
  expect(r1).toBeGreaterThan(200);
  expect(Math.max(g1 ?? 255, b1 ?? 255)).toBeLessThan(60);
  expect(b2).toBeGreaterThan(200);
  expect(Math.max(r2 ?? 255, g2 ?? 255)).toBeLessThan(60);
  watch.assertClean();
});

test('says plainly when a file is not a TIFF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/tiff-to-png');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.tif',
    mimeType: 'image/tiff',
    buffer: Buffer.from('this is plain text, not an image'),
  });
  await page.getByRole('button', { name: 'Convert' }).click();
  await expect(page.getByText('This file is not a TIFF image.')).toBeVisible();
  watch.assertClean();
});
