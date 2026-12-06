import exifr from 'exifr';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** The file with its EXIF APP1 segments taken out: everything else must come back as it was. */
function withoutExif(jpeg: Uint8Array): number[] {
  const out = [...jpeg.subarray(0, 2)];
  let pos = 2;
  while (pos + 4 <= jpeg.length && jpeg[pos] === 0xff && jpeg[pos + 1] !== 0xda) {
    const length = ((jpeg[pos + 2] ?? 0) << 8) | (jpeg[pos + 3] ?? 0);
    const end = pos + 2 + length;
    const exif =
      jpeg[pos + 1] === 0xe1 && String.fromCharCode(...jpeg.subarray(pos + 4, pos + 8)) === 'Exif';
    if (!exif) out.push(...jpeg.subarray(pos, end));
    pos = end;
  }
  out.push(...jpeg.subarray(pos));
  return out;
}

test('writes fields into a JPEG from this browser and leaves the picture bytes alone', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/exif-editor');
  const jpeg = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 16;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.fillStyle = '#2060a0';
    context.fillRect(0, 0, 32, 16);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (!blob) throw new Error('no JPEG');
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  // macOS WebKit's canvas JPEG encoder writes a minimal EXIF APP1 block (resolution tags);
  // strip any encoder-emitted EXIF so this test reliably exercises adding EXIF to a bare JPEG.
  const original = new Uint8Array(withoutExif(new Uint8Array(jpeg)));
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'blue.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(original) });
  await expect(page.getByText('This photo has no EXIF block.', { exact: false })).toBeVisible();

  await page.getByLabel('Artist').fill('Sam Okafor');
  await page.getByLabel('Date taken').fill('2023-12-31 23:59:58');
  await page.getByLabel('Latitude').fill('-33.8568');
  await page.getByLabel('Longitude').fill('151.2153');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/^Saved: 3 fields written\./).first()).toBeVisible();

  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download blue.jpg' }).click(),
  );
  expect(file.savedAs).toBe('blue.jpg');
  const saved = new Uint8Array(file.bytes);
  expect(withoutExif(saved)).toEqual([...original]);

  const tags = (await exifr.parse(saved, { gps: true, reviveValues: false })) as Record<
    string,
    unknown
  >;
  expect(tags.Artist).toBe('Sam Okafor');
  expect(tags.DateTimeOriginal).toBe('2023:12:31 23:59:58');
  expect(tags.GPSLatitudeRef).toBe('S');
  expect(tags.GPSLongitudeRef).toBe('E');
  expect(tags.latitude as number).toBeCloseTo(-33.8568, 4);
  expect(tags.longitude as number).toBeCloseTo(151.2153, 4);
  watch.assertClean();
});

test('removes every EXIF field from the sample photo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/exif-editor');
  await page.getByRole('button', { name: 'Load a sample photo' }).click();
  await expect(page.getByLabel('Artist')).toHaveValue('Alex Rivera');
  await expect(page.getByLabel('Latitude')).toHaveValue('43.2965');

  await page.getByRole('switch', { name: 'Remove all EXIF' }).click();
  await page.getByRole('button', { name: 'Remove EXIF' }).click();
  await expect(
    page.getByText('EXIF removed. The picture data is unchanged.').first(),
  ).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download sample-photo.jpg' }).click(),
  );
  const saved = new Uint8Array(file.bytes);
  expect(withoutExif(saved)).toEqual([...saved]);
  expect(saved[0]).toBe(0xff);
  expect(saved[1]).toBe(0xd8);
  watch.assertClean();
});

test('says in words when the file is not a JPEG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/exif-editor');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('not a photo at all'),
  });
  await expect(
    page.getByRole('region', { name: 'EXIF Editor for JPEG Photos' }).getByRole('alert'),
  ).toContainText('This file is not a JPEG.');
  watch.assertClean();
});
