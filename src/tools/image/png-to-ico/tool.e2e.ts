import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

type Page = Parameters<typeof openTool>[0];

type Entry = {
  /** The directory's width and height bytes, where 0 stands for 256. */
  width: number;
  height: number;
  colours: number;
  reserved: number;
  planes: number;
  bitsPerPixel: number;
  /** The stored PNG's own width and height and its colour type (6 is RGBA). */
  png: { width: number; height: number; colourType: number | undefined };
  bytes: Buffer;
};

/** Reads an ICO's header and directory as the format defines them. */
function readIco(ico: Buffer): Entry[] {
  expect(ico.readUInt16LE(0), 'reserved').toBe(0);
  expect(ico.readUInt16LE(2), 'type 1 is an icon').toBe(1);
  const count = ico.readUInt16LE(4);
  return Array.from({ length: count }, (_, i) => {
    const at = 6 + 16 * i;
    const length = ico.readUInt32LE(at + 8);
    const offset = ico.readUInt32LE(at + 12);
    expect(offset + length, 'image inside the file').toBeLessThanOrEqual(ico.length);
    const bytes = ico.subarray(offset, offset + length);
    return {
      width: ico[at]!,
      height: ico[at + 1]!,
      colours: ico[at + 2]!,
      reserved: ico[at + 3]!,
      planes: ico.readUInt16LE(at + 4),
      bitsPerPixel: ico.readUInt16LE(at + 6),
      png: { ...pngSize(bytes), colourType: bytes[25] },
      bytes,
    };
  });
}

/** The alpha value at each point of a PNG, as this browser decodes it. */
async function alphaAt(page: Page, png: Buffer, points: [number, number][]): Promise<number[]> {
  return page.evaluate(
    async ({ base64, points }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => context.getImageData(x, y, 1, 1).data[3]!);
    },
    { base64: png.toString('base64'), points },
  );
}

async function makeIco(page: Page, name: string, png: Buffer, described: string): Promise<Entry[]> {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'image/png', buffer: png });
  await expect(page.getByText(described)).toBeVisible();
  await page.getByRole('button', { name: 'Make ICO files' }).click();
  const icoName = name.replace(/\.png$/, '.ico');
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: `Save ${icoName}`, exact: true }).click(),
  );
  expect(file.name).toBe(icoName);
  return readIco(Buffer.from(file.bytes));
}

test('packs a transparent PNG into an ICO with the 16, 32, 48 and 256 sizes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/png-to-ico');
  for (const size of [16, 32, 48, 256]) {
    await expect(page.getByRole('switch', { name: `${size} × ${size}` })).toBeChecked();
  }
  for (const size of [24, 64, 128]) {
    await expect(page.getByRole('switch', { name: `${size} × ${size}` })).not.toBeChecked();
  }
  const entries = await makeIco(
    page,
    'mark.png',
    makePng(256, 256, { alpha: true }),
    '256 × 256 px',
  );
  expect(entries.map(({ bytes: _, ...entry }) => entry)).toEqual(
    [16, 32, 48, 256].map((size) => ({
      // The ICO directory has one byte per side, so 256 is written as 0.
      width: size === 256 ? 0 : size,
      height: size === 256 ? 0 : size,
      colours: 0,
      reserved: 0,
      planes: 1,
      bitsPerPixel: 32,
      png: { width: size, height: size, colourType: 6 },
    })),
  );
  // makePng's right half is fully transparent and its left half opaque: kept at every size.
  for (const entry of entries) {
    const side = entry.png.width;
    const quarter = Math.floor(side / 4);
    expect(
      await alphaAt(page, entry.bytes, [
        [quarter, quarter],
        [side - 1 - quarter, side - 1 - quarter],
      ]),
      `${side} px`,
    ).toEqual([255, 0]);
  }
  watch.assertClean();
});

test('fits a wide PNG whole on a transparent square', async ({ page }) => {
  await openTool(page, 'image/png-to-ico');
  const [, , , large] = await makeIco(page, 'banner.png', makePng(300, 100), '300 × 100 px');
  expect(large?.png).toEqual({ width: 256, height: 256, colourType: 6 });
  // 300 × 100 drawn 256 wide is about 85 high, centred: bars above and below, picture between.
  expect(
    await alphaAt(page, large!.bytes, [
      [128, 20],
      [128, 128],
      [128, 235],
    ]),
  ).toEqual([0, 255, 0]);
});

test('enlarges a PNG smaller than 256 px to fill the 256 px icon', async ({ page }) => {
  await openTool(page, 'image/png-to-ico');
  const entries = await makeIco(page, 'small.png', makePng(64, 64), '64 × 64 px');
  expect(entries.map((entry) => entry.png.width)).toEqual([16, 32, 48, 256]);
  expect(
    await alphaAt(page, entries[3]!.bytes, [
      [2, 2],
      [253, 253],
    ]),
  ).toEqual([255, 255]);
});
