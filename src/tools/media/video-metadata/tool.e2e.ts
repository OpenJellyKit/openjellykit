import { expect, openTool, test, watchPage } from '@e2e/support';

function u32(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value >>> 0);
  return out;
}

function u16(value: number): Buffer {
  const out = Buffer.alloc(2);
  out.writeUInt16BE(value);
  return out;
}

function box(type: string, ...payload: Buffer[]): Buffer {
  const body = Buffer.concat(payload);
  return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body]);
}

function full(type: string, ...payload: Buffer[]): Buffer {
  return box(type, u32(0), ...payload);
}

/** A portrait phone clip's index: H.264 High 4.0 stored 1920 × 1080, rotated 90°, with a location. */
function phoneClip(): Buffer {
  const rotated = [0, 0x10000, 0, 0xffff0000, 0, 0, 0, 0, 0x40000000].map(u32);
  // Version 0, flags 3: enabled and in the movie.
  const tkhd = box(
    'tkhd',
    u32(3),
    u32(0),
    u32(0),
    u32(1),
    u32(0),
    u32(3000),
    Buffer.alloc(16),
    ...rotated,
    u32(1920 * 65536),
    u32(1080 * 65536),
  );
  const mdhd = full('mdhd', u32(0), u32(0), u32(30000), u32(90090), u16(0x15c7), u16(0));
  const hdlr = full('hdlr', u32(0), Buffer.from('vide'), Buffer.alloc(13));
  const avc1 = box(
    'avc1',
    Buffer.alloc(6),
    u16(1),
    Buffer.alloc(16),
    u16(1920),
    u16(1080),
    u32(0x480000),
    u32(0x480000),
    u32(0),
    u16(1),
    Buffer.alloc(32),
    u16(0x18),
    u16(0xffff),
    box('avcC', Buffer.from([1, 0x64, 0, 0x28, 0xff, 0xe0])),
  );
  const stbl = box(
    'stbl',
    full('stsd', u32(1), avc1),
    full('stts', u32(1), u32(90), u32(1001)),
    full('stsz', u32(20000), u32(90)),
  );
  const trak = box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', stbl)));
  const place = Buffer.from('+48.8584+002.2945/', 'latin1');
  const udta = box('udta', box('©xyz', u16(place.length), u16(0x15c7), place));
  const mvhd = full('mvhd', u32(0), u32(0), u32(1000), u32(3003), Buffer.alloc(80));
  const ftyp = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isommp41'));
  return Buffer.concat([ftyp, box('moov', mvhd, trak, udta), box('mdat', Buffer.alloc(256))]);
}

test('reads a rotated phone clip and flags its location', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-metadata');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'clip.mp4',
    mimeType: 'video/mp4',
    buffer: phoneClip(),
  });
  await expect(
    page.getByText('This video records the place where it was made.', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('1080 × 1920').first()).toBeVisible();
  await expect(page.getByText('48.858400, 2.294500').first()).toBeVisible();
  await expect(page.getByText('avc1.640028').first()).toBeVisible();
  await expect(page.getByText('H.264 (AVC), High profile, level 4').first()).toBeVisible();
  await expect(page.getByText('This browser', { exact: true })).toBeVisible();
  watch.assertClean();
});

test('says plainly when a file is not a video it can read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-metadata');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('these are notes, not a video at all'),
  });
  await expect(page.getByText('so its structure cannot be read', { exact: false })).toBeVisible();
  watch.assertClean();
});
