import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts in GIF mode with dithering and says what a photo loses', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/jpg-to-gif');
  await expect(page.getByLabel('Save as')).toHaveValue('gif');
  await expect(page.getByLabel('Dithering')).toHaveValue('floyd-steinberg');
  // A photo-like JPEG made by this browser: a smooth two-way gradient with a soft light spot.
  const jpeg = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    const across = context.createLinearGradient(0, 0, 240, 160);
    across.addColorStop(0, '#1d4e89');
    across.addColorStop(0.5, '#f4a259');
    across.addColorStop(1, '#5b8e7d');
    context.fillStyle = across;
    context.fillRect(0, 0, 240, 160);
    const spot = context.createRadialGradient(80, 60, 5, 80, 60, 90);
    spot.addColorStop(0, 'rgba(255,255,240,0.9)');
    spot.addColorStop(1, 'rgba(255,255,240,0)');
    context.fillStyle = spot;
    context.fillRect(0, 0, 240, 160);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
    if (!blob) throw new Error('no jpeg');
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'sunset.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(jpeg),
  });
  await page.getByRole('button', { name: 'Convert images' }).click();
  const gif = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save sunset.gif', exact: true }).click(),
  );
  expect(gif.bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');
  expect([gif.bytes.readUInt16LE(6), gif.bytes.readUInt16LE(8)]).toEqual([240, 160]);
  const notes = page.getByRole('status').filter({ hasText: 'About the GIF files' });
  await expect(notes).toContainText(
    /sunset\.jpg: the picture has [\d,]+ colours and the GIF keeps \d+/,
  );
  // The page says so exactly when the GIF came out larger than the JPG.
  const larger = notes.getByText(/sunset\.jpg: the GIF \(.+\) is larger than the original/);
  await expect(larger).toHaveCount(gif.bytes.length > jpeg.length ? 1 : 0);
  watch.assertClean();
});

test('refuses a photo wider than 4096 px, with its size, and converts the rest', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/jpg-to-gif');
  const [wide, small] = await page.evaluate(async () => {
    const jpeg = async (width: number, height: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.fillStyle = '#3a7d44';
      context.fillRect(0, 0, width, height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
      if (!blob) throw new Error('no jpeg');
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    };
    return [await jpeg(5000, 8), await jpeg(32, 24)];
  });
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'panorama.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(wide) },
    { name: 'thumb.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(small) },
  ]);
  await page.getByRole('button', { name: 'Convert images' }).click();
  await expect(page.getByText('This picture is too large to save as a GIF here.')).toBeVisible();
  await expect(
    page.getByText('It is 5000 × 8 px; GIF output takes up to 4096 px a side. Resize it first.'),
  ).toBeVisible();
  const gif = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save thumb.gif', exact: true }).click(),
  );
  expect([gif.bytes.readUInt16LE(6), gif.bytes.readUInt16LE(8)]).toEqual([32, 24]);
  watch.assertClean();
});
