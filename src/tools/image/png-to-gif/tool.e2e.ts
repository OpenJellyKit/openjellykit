import { deflateSync, crc32 } from 'node:zlib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A red badge, 40 × 40: solid on the left, two soft columns (alpha 100 and 200), clear after. */
function softEdgedPng(): Buffer {
  const size = 40;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const at = y * (size * 4 + 1) + 1 + x * 4;
      const alpha = x < 20 ? 255 : x === 20 ? 200 : x === 21 ? 100 : 0;
      raw.set([220, 30, 40, alpha], at);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('starts in GIF mode, keeps transparency and warns about soft edges', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/png-to-gif');
  await expect(page.getByLabel('Save as')).toHaveValue('gif');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'badge.png',
    mimeType: 'image/png',
    buffer: softEdgedPng(),
  });
  await page.getByRole('button', { name: 'Convert images' }).click();
  const gif = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save badge.gif', exact: true }).click(),
  );
  expect(gif.bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');
  expect([gif.bytes.readUInt16LE(6), gif.bytes.readUInt16LE(8)]).toEqual([40, 40]);
  const control = gif.bytes.indexOf(Buffer.from([0x21, 0xf9, 0x04]));
  expect(control).toBeGreaterThan(0);
  expect((gif.bytes[control + 3] ?? 0) & 1).toBe(1);
  const notes = page.getByRole('status').filter({ hasText: 'About the GIF files' });
  await expect(notes).toContainText('badge.png: 80 pixels were partly see-through.');
  await expect(notes).not.toContainText('colours and the GIF keeps');
  watch.assertClean();
});
