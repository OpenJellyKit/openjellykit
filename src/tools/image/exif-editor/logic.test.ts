import exifr from 'exifr';
import piexif from 'piexifjs';
import { describe, expect, it } from 'vitest';
import {
  changesFrom,
  countChanges,
  MAX_TEXT_BYTES,
  openJpeg,
  parseDateTaken,
  toDms,
  writeExif,
  type ExifFields,
  type JpegInfo,
} from './logic';
import { s } from './strings';

/* ------------------------------------------------------------------------ */
/* Fixtures: JPEG structure built by hand, EXIF blocks by hand or piexifjs. */
/* ------------------------------------------------------------------------ */

const bytes = (...parts: (number[] | Uint8Array | string)[]): Uint8Array<ArrayBuffer> => {
  const flat: number[] = [];
  for (const part of parts) {
    if (typeof part === 'string') for (const ch of part) flat.push(ch.charCodeAt(0) & 0xff);
    else flat.push(...part);
  }
  return new Uint8Array(flat);
};

const SOI = [0xff, 0xd8];
const JFIF = bytes([0xff, 0xe0, 0, 16], 'JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]);
const DQT = bytes([0xff, 0xdb, 0, 67, 0], new Uint8Array(64).fill(1));
const SOF = bytes([0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0]);
const DHT = bytes([0xff, 0xc4, 0, 20, 0, 1], new Uint8Array(15), [0]);
const SOS = bytes([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]);
// Entropy-coded data with a stuffed 0xFF and a restart marker, then the end marker.
const SCAN = bytes([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0x78]);
const EOI = [0xff, 0xd9];

function jpeg(...app: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return bytes(SOI, JFIF, ...app, DQT, SOF, DHT, SOS, SCAN, EOI);
}

function app1(payload: Uint8Array): Uint8Array {
  return bytes([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff], payload);
}

function exifSegment(dict: piexif.ExifDict): Uint8Array {
  return app1(bytes(piexif.dump(dict)));
}

type RawEntry = { tag: number; type: number; count: number; value: number[] };

/** A little-endian EXIF block from raw IFD0 entries (values given as bytes), for hostile cases. */
function rawExif(entries: RawEntry[], next = 0): Uint8Array {
  const tiff: number[] = [0x49, 0x49, 42, 0, 8, 0, 0, 0];
  const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
  tiff.push(...u16(entries.length));
  for (const entry of entries) {
    tiff.push(...u16(entry.tag), ...u16(entry.type), ...u32(entry.count), ...entry.value);
  }
  tiff.push(...u32(next));
  return app1(bytes('Exif\0\0', tiff));
}

async function readBack(file: Uint8Array) {
  return exifr.parse(file, {
    tiff: true,
    exif: true,
    gps: true,
    ifd1: true,
    reviveValues: false,
    translateValues: false,
    mergeOutput: true,
  }) as Promise<Record<string, unknown> | undefined>;
}

/** Where the first EXIF segment sits in a JPEG built by `jpeg()`: right after the JFIF segment. */
const EXIF_AT = 2 + JFIF.length;

function expectOnlyExifChanged(before: Uint8Array, after: Uint8Array, oldLength: number) {
  const newLength = ((after[EXIF_AT + 2] ?? 0) << 8) + (after[EXIF_AT + 3] ?? 0) + 2;
  expect([after[EXIF_AT], after[EXIF_AT + 1]]).toEqual([0xff, 0xe1]);
  expect(after.subarray(0, EXIF_AT)).toEqual(before.subarray(0, EXIF_AT));
  expect(after.subarray(EXIF_AT + newLength)).toEqual(before.subarray(EXIF_AT + oldLength));
}

const CAMERA: piexif.ExifDict = {
  '0th': {
    [piexif.ImageIFD.Make]: 'OldMake',
    [piexif.ImageIFD.Model]: 'OldModel',
    [piexif.ImageIFD.Artist]: 'Old Artist',
    [piexif.ImageIFD.Orientation]: 6,
    [piexif.ImageIFD.Software]: 'Firmware 1.2',
  },
  Exif: {
    [piexif.ExifIFD.DateTimeOriginal]: '2019:12:31 23:59:58',
    [piexif.ExifIFD.SubSecTimeOriginal]: '42',
    [piexif.ExifIFD.ExposureTime]: [1, 250],
    [piexif.ExifIFD.FNumber]: [28, 10],
  },
  GPS: {
    [piexif.GPSIFD.GPSLatitudeRef]: 'S',
    [piexif.GPSIFD.GPSLatitude]: [
      [33, 1],
      [51, 1],
      [2448, 100],
    ],
    [piexif.GPSIFD.GPSLongitudeRef]: 'E',
    [piexif.GPSIFD.GPSLongitude]: [
      [151, 1],
      [12, 1],
      [5508, 100],
    ],
    [piexif.GPSIFD.GPSAltitude]: [58, 1],
  },
};

/* ------------------------------------------------------------------------ */

describe('openJpeg', () => {
  it('reads a JPEG with no EXIF', async () => {
    const info = await openJpeg(jpeg());
    expect(info.hasExif).toBe(false);
    expect(info.damaged).toBe(false);
    expect(info.truncated).toBe(false);
    expect(Object.values(info.fields).every((v) => v === '')).toBe(true);
    expect(Object.values(info.present).some(Boolean)).toBe(false);
  });

  it('reads the fields it edits, and the orientation it leaves alone', async () => {
    const info = await openJpeg(jpeg(exifSegment(CAMERA)));
    expect(info.fields).toEqual({
      dateTaken: '2019-12-31 23:59:58',
      make: 'OldMake',
      model: 'OldModel',
      artist: 'Old Artist',
      copyright: '',
      description: '',
      latitude: '-33.8568',
      longitude: '151.2153',
    });
    expect(info.present.copyright).toBe(false);
    expect(info.present.location).toBe(true);
    expect(info.orientation).toBe(6);
    expect(info.unknownTags).toBe(0);
  });

  it('refuses what is not a JPEG, and a JPEG cut short before its picture', async () => {
    await expect(openJpeg(new Uint8Array())).rejects.toThrow(s.notJpeg);
    await expect(openJpeg(bytes([0x89], 'PNG\r\n\x1a\n'))).rejects.toThrow(s.notJpeg);
    const whole = jpeg(exifSegment(CAMERA));
    await expect(openJpeg(whole.subarray(0, 40))).rejects.toThrow(s.cutShort);
    await expect(openJpeg(bytes(SOI, [0x00, 0x01, 0x02, 0x03]))).rejects.toThrow(s.damagedJpeg);
    await expect(openJpeg(bytes(SOI, [0xff, 0xe1, 0, 1], SOS))).rejects.toThrow(s.damagedJpeg);
    await expect(openJpeg(bytes(SOI, EOI))).rejects.toThrow(s.damagedJpeg);
  });

  it('notices a JPEG cut short inside its picture data, and still reads its EXIF', async () => {
    const whole = jpeg(exifSegment(CAMERA));
    const info = await openJpeg(whole.subarray(0, whole.length - 4));
    expect(info.truncated).toBe(true);
    expect(info.fields.make).toBe('OldMake');
  });

  it('reports a damaged EXIF block instead of trusting it', async () => {
    const outside: RawEntry = { tag: 271, type: 2, count: 50, value: [0x00, 0xf0, 0, 0] };
    const huge: RawEntry = { tag: 271, type: 1, count: 0x7fffffff, value: [8, 0, 0, 0] };
    const badType: RawEntry = { tag: 271, type: 99, count: 1, value: [0, 0, 0, 0] };
    for (const block of [
      rawExif([outside]),
      rawExif([huge]),
      rawExif([badType]),
      rawExif([], 8), // IFD1 is IFD0 again: a loop.
      app1(bytes('Exif\0\0', 'XX*\0')),
      app1(bytes('Exif\0\0', [0x49, 0x49, 42, 0, 0xff, 0xff, 0, 0])),
    ]) {
      const info = await openJpeg(jpeg(block));
      expect(info.hasExif).toBe(true);
      expect(info.damaged).toBe(true);
    }
  });

  it('counts fields outside the standard list, which a rewrite cannot keep', async () => {
    const make: RawEntry = { tag: 271, type: 2, count: 4, value: [0x41, 0x42, 0x43, 0] };
    const odd: RawEntry = { tag: 0xc0de, type: 3, count: 1, value: [7, 0, 0, 0] };
    const file = jpeg(rawExif([make, odd]));
    const info = await openJpeg(file);
    expect(info.unknownTags).toBe(1);
    expect(info.fields.make).toBe('ABC');
    const out = await writeExif(file, { mode: 'edit', changes: { model: 'M' } });
    expect((await openJpeg(out.bytes)).unknownTags).toBe(0);
    expect(await readBack(out.bytes)).toMatchObject({ Make: 'ABC', Model: 'M' });
  });
});

describe('writeExif: editing', () => {
  it('writes every field into a JPEG that had no EXIF, read back independently', async () => {
    const before = jpeg();
    const out = await writeExif(before, {
      mode: 'edit',
      changes: {
        dateTaken: '2024-06-01 14:30',
        make: 'Example Optics',
        model: 'EX-100',
        artist: 'Alex Rivera',
        copyright: '© 2024 Alex Rivera',
        description: 'Harbour at dawn',
        location: { latitude: '48.8584', longitude: '-122.4194' },
      },
    });
    const read = await readBack(out.bytes);
    expect(read).toMatchObject({
      DateTimeOriginal: '2024:06:01 14:30:00',
      Make: 'Example Optics',
      Model: 'EX-100',
      Artist: 'Alex Rivera',
      Copyright: '© 2024 Alex Rivera',
      ImageDescription: 'Harbour at dawn',
      GPSLatitudeRef: 'N',
      GPSLongitudeRef: 'W',
    });
    expect(read?.GPSLatitude).toEqual([48, 51, 30.24]);
    expect(read?.GPSLongitude).toEqual([122, 25, 9.84]);
    expect(read?.latitude).toBeCloseTo(48.8584, 9);
    expect(read?.longitude).toBeCloseTo(-122.4194, 9);
    // The new segment goes after the JFIF header; nothing else moves.
    expectOnlyExifChanged(before, out.bytes, 0);
    expect(out.exifBytes).toBe(out.bytes.length - before.length);
  });

  it('changes and removes single fields, and leaves the rest of the block alone', async () => {
    const before = jpeg(exifSegment(CAMERA));
    const oldLength = exifSegment(CAMERA).length;
    const out = await writeExif(before, {
      mode: 'edit',
      changes: { model: 'NewModel', artist: null, copyright: 'CC BY 4.0', dateTaken: null },
    });
    const read = await readBack(out.bytes);
    expect(read).toMatchObject({
      Make: 'OldMake',
      Model: 'NewModel',
      Copyright: 'CC BY 4.0',
      Orientation: 6,
      Software: 'Firmware 1.2',
      ExposureTime: 0.004,
      FNumber: 2.8,
      GPSLatitudeRef: 'S',
      GPSAltitude: 58,
    });
    expect(read?.Artist).toBeUndefined();
    expect(read?.DateTimeOriginal).toBeUndefined();
    // The fraction of a second belonged to the removed time.
    expect(read?.SubSecTimeOriginal).toBeUndefined();
    expectOnlyExifChanged(before, out.bytes, oldLength);
  });

  it('treats a field cleared to blank as removed', async () => {
    const out = await writeExif(jpeg(exifSegment(CAMERA)), {
      mode: 'edit',
      changes: { make: '   ', location: { latitude: '', longitude: ' ' } },
    });
    const read = await readBack(out.bytes);
    expect(read?.Make).toBeUndefined();
    expect(read?.latitude).toBeUndefined();
    expect(read?.GPSAltitude).toBeUndefined();
  });

  it('removes the whole GPS block when the location is removed', async () => {
    const out = await writeExif(jpeg(exifSegment(CAMERA)), {
      mode: 'edit',
      changes: { location: null },
    });
    const info = await openJpeg(out.bytes);
    expect(info.present.location).toBe(false);
    const read = await readBack(out.bytes);
    expect(read?.GPSAltitude).toBeUndefined();
    expect(read?.Make).toBe('OldMake');
  });

  it('moves a location, keeping other GPS fields', async () => {
    const out = await writeExif(jpeg(exifSegment(CAMERA)), {
      mode: 'edit',
      changes: { location: { latitude: '0', longitude: '-0,5' } },
    });
    const read = await readBack(out.bytes);
    expect(read).toMatchObject({ GPSLatitudeRef: 'N', GPSLongitudeRef: 'W', GPSAltitude: 58 });
    expect(read?.longitude).toBeCloseTo(-0.5, 9);
    expect((await openJpeg(out.bytes)).fields).toMatchObject({ latitude: '0', longitude: '-0.5' });
  });

  it('writes and reads back text in any script as UTF-8', async () => {
    const artist = 'José Müller · 東京 · Ελένη · 📷';
    const out = await writeExif(jpeg(), {
      mode: 'edit',
      changes: { artist, description: 'مرفأ عند الفجر' },
    });
    expect(await readBack(out.bytes)).toMatchObject({
      Artist: artist,
      ImageDescription: 'مرفأ عند الفجر',
    });
    expect((await openJpeg(out.bytes)).fields.artist).toBe(artist);
  });

  it('reads an old Latin-1 text field as Latin-1', async () => {
    const make: RawEntry = { tag: 271, type: 2, count: 4, value: [0x43, 0x61, 0xe9, 0] };
    expect((await openJpeg(jpeg(rawExif([make])))).fields.make).toBe('Caé');
  });

  it('keeps the thumbnail, and drops one it cannot parse rather than fail', async () => {
    const thumb = bytes(SOI, DQT, SOF, DHT, SOS, SCAN, EOI);
    const withThumb = jpeg(
      exifSegment({
        '0th': { [piexif.ImageIFD.Make]: 'T' },
        '1st': {},
        thumbnail: bytesToBinary(thumb),
      }),
    );
    expect((await openJpeg(withThumb)).hasThumbnail).toBe(true);
    const kept = await writeExif(withThumb, { mode: 'edit', changes: { model: 'X' } });
    expect(kept.thumbnailDropped).toBe(false);
    expect((await openJpeg(kept.bytes)).hasThumbnail).toBe(true);

    // IFD1 pointing at 16 bytes that are not a JPEG.
    const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, 0, 0];
    const entries: RawEntry[] = [
      { tag: 513, type: 4, count: 1, value: u32(8 + 2 + 2 * 12 + 4) },
      { tag: 514, type: 4, count: 1, value: u32(16) },
    ];
    const ifd1At = 8 + 2 + 0 * 12 + 4;
    const tiff: number[] = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 0, 0, ...u32(ifd1At)];
    tiff.push(2, 0);
    for (const e of entries) tiff.push(e.tag & 0xff, e.tag >> 8, e.type, 0, 1, 0, 0, 0, ...e.value);
    tiff.push(0, 0, 0, 0, ...new Uint8Array(16).fill(7));
    const broken = jpeg(app1(bytes('Exif\0\0', tiff)));
    const info = await openJpeg(broken);
    expect(info.damaged).toBe(false);
    const dropped = await writeExif(broken, { mode: 'edit', changes: { make: 'Y' } });
    expect(dropped.thumbnailDropped).toBe(true);
    expect(await readBack(dropped.bytes)).toMatchObject({ Make: 'Y' });
  });

  it('replaces a damaged block with one holding only the new fields', async () => {
    const outside: RawEntry = { tag: 271, type: 2, count: 50, value: [0x00, 0xf0, 0, 0] };
    const out = await writeExif(jpeg(rawExif([outside])), {
      mode: 'edit',
      changes: { artist: 'Fixed' },
    });
    const info = await openJpeg(out.bytes);
    expect(info.damaged).toBe(false);
    expect(info.fields.artist).toBe('Fixed');
    expect(info.fields.make).toBe('');
  });

  it('rewrites only the first of two EXIF segments', async () => {
    const second = exifSegment({ '0th': { [piexif.ImageIFD.Make]: 'Second' } });
    const before = jpeg(exifSegment(CAMERA), second);
    const out = await writeExif(before, { mode: 'edit', changes: { make: 'First' } });
    expect((await openJpeg(out.bytes)).fields.make).toBe('First');
    const tail = out.bytes.subarray(
      out.bytes.length - (before.length - EXIF_AT - exifSegment(CAMERA).length),
    );
    expect(tail).toEqual(before.subarray(EXIF_AT + exifSegment(CAMERA).length));
  });

  it('keeps the EXIF 2.31 time-zone fields piexifjs does not know by itself', async () => {
    const block = exifSegment({
      '0th': { [piexif.ImageIFD.Make]: 'Z' },
      Exif: { 36880: '+02:00', [piexif.ExifIFD.DateTimeOriginal]: '2020:01:01 00:00:00' },
    });
    const out = await writeExif(jpeg(block), { mode: 'edit', changes: { model: 'Q' } });
    expect(await readBack(out.bytes)).toMatchObject({ OffsetTime: '+02:00', Model: 'Q' });
    // Changing the date taken drops its own time zone, which described the old time.
    const zoned = exifSegment({
      Exif: { 36881: '+05:30', [piexif.ExifIFD.DateTimeOriginal]: '2020:01:01 00:00:00' },
    });
    const moved = await writeExif(jpeg(zoned), {
      mode: 'edit',
      changes: { dateTaken: '2021-02-03 04:05:06' },
    });
    const read = await readBack(moved.bytes);
    expect(read?.DateTimeOriginal).toBe('2021:02:03 04:05:06');
    expect(read?.OffsetTimeOriginal).toBeUndefined();
  });

  it('refuses text that is too long, and a block that would not fit a JPEG segment', async () => {
    const long = 'é'.repeat(MAX_TEXT_BYTES / 2 + 1);
    await expect(
      writeExif(jpeg(), { mode: 'edit', changes: { description: long } }),
    ).rejects.toThrow(s.tooLong('Description', MAX_TEXT_BYTES));
    const exact = 'x'.repeat(MAX_TEXT_BYTES);
    await expect(
      writeExif(jpeg(), { mode: 'edit', changes: { description: exact } }),
    ).resolves.toBeDefined();
    const big = exifSegment({ Exif: { [piexif.ExifIFD.MakerNote]: 'm'.repeat(64_000) } });
    await expect(
      writeExif(jpeg(big), { mode: 'edit', changes: { description: exact } }),
    ).rejects.toThrow(s.blockTooLarge);
  });

  it('refuses a bad date, latitude or longitude with the reason', async () => {
    const edit = (changes: Parameters<typeof writeExif>[1] & { mode: 'edit' }) =>
      writeExif(jpeg(), changes);
    await expect(edit({ mode: 'edit', changes: { dateTaken: 'last Tuesday' } })).rejects.toThrow(
      s.badDate('last Tuesday'),
    );
    await expect(
      edit({ mode: 'edit', changes: { location: { latitude: '91', longitude: '0' } } }),
    ).rejects.toThrow(s.badLatitude('91'));
    await expect(
      edit({ mode: 'edit', changes: { location: { latitude: '1', longitude: '180.5' } } }),
    ).rejects.toThrow(s.badLongitude('180.5'));
    await expect(
      edit({ mode: 'edit', changes: { location: { latitude: '1e2', longitude: '0' } } }),
    ).rejects.toThrow(s.badLatitude('1e2'));
    await expect(
      edit({ mode: 'edit', changes: { location: { latitude: '45', longitude: '' } } }),
    ).rejects.toThrow(s.locationNeedsBoth);
  });
});

describe('writeExif: removing all EXIF', () => {
  it('cuts the EXIF segment out and nothing else', async () => {
    const segment = exifSegment(CAMERA);
    const before = jpeg(segment);
    const out = await writeExif(before, { mode: 'remove-all', keepOrientation: false });
    expect(out.bytes).toEqual(jpeg());
    expect(out.exifBytes).toBe(0);
    expect(await readBack(out.bytes)).toBeUndefined();
  });

  it('keeps only the orientation when asked, so the photo still shows upright', async () => {
    const out = await writeExif(jpeg(exifSegment(CAMERA)), {
      mode: 'remove-all',
      keepOrientation: true,
    });
    const read = await readBack(out.bytes);
    expect(read).toEqual({ Orientation: 6 });
    const upright = await writeExif(
      jpeg(
        exifSegment({ '0th': { [piexif.ImageIFD.Orientation]: 1, [piexif.ImageIFD.Make]: 'U' } }),
      ),
      { mode: 'remove-all', keepOrientation: true },
    );
    expect(upright.bytes).toEqual(jpeg());
  });

  it('removes every EXIF segment, damaged ones included, and leaves a plain JPEG alone', async () => {
    const outside: RawEntry = { tag: 271, type: 2, count: 50, value: [0x00, 0xf0, 0, 0] };
    const out = await writeExif(jpeg(rawExif([outside]), exifSegment(CAMERA)), {
      mode: 'remove-all',
      keepOrientation: true,
    });
    expect(out.bytes).toEqual(jpeg());
    expect((await writeExif(jpeg(), { mode: 'remove-all', keepOrientation: true })).bytes).toEqual(
      jpeg(),
    );
  });

  it('keeps XMP and other APP1 segments, which are not EXIF', async () => {
    const xmp = app1(bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>'));
    const out = await writeExif(jpeg(exifSegment(CAMERA), xmp), {
      mode: 'remove-all',
      keepOrientation: false,
    });
    expect(out.bytes).toEqual(jpeg(xmp));
  });
});

describe('parseDateTaken', () => {
  it('reads the usual ways of writing a date and time', () => {
    expect(parseDateTaken('2024-06-01 14:30')).toBe('2024:06:01 14:30:00');
    expect(parseDateTaken(' 2024:06:01 14:30:05 ')).toBe('2024:06:01 14:30:05');
    expect(parseDateTaken('2024-06-01T09:05:59')).toBe('2024:06:01 09:05:59');
    expect(parseDateTaken('2024/6/1 7:05')).toBe('2024:06:01 07:05:00');
    expect(parseDateTaken('2024-06-01')).toBe('2024:06:01 00:00:00');
    expect(parseDateTaken('2024-02-29 23:59:59')).toBe('2024:02:29 23:59:59');
    expect(parseDateTaken('2000-02-29 00:00')).toBe('2000:02:29 00:00:00');
  });

  it('refuses dates and times that do not exist', () => {
    for (const text of [
      '2023-02-29 10:00',
      '1900-02-29 10:00',
      '2024-04-31 10:00',
      '2024-13-01 10:00',
      '2024-00-10 10:00',
      '2024-06-01 24:00',
      '2024-06-01 12:60',
      '2024-06-01 12:00:60',
      '0000-01-01 00:00',
      '24-06-01 10:00',
      '',
      '２０２４-06-01',
    ]) {
      expect(() => parseDateTaken(text), text).toThrow(s.badDate(text.trim()));
    }
  });
});

describe('toDms', () => {
  it('splits degrees into whole degrees, minutes and seconds to 1/10,000', () => {
    expect(toDms(48.8584)).toEqual([
      [48, 1],
      [51, 1],
      [302400, 10000],
    ]);
    expect(toDms(-33.8568)).toEqual([
      [33, 1],
      [51, 1],
      [244800, 10000],
    ]);
    expect(toDms(0)).toEqual([
      [0, 1],
      [0, 1],
      [0, 10000],
    ]);
    expect(toDms(180)).toEqual([
      [180, 1],
      [0, 1],
      [0, 10000],
    ]);
  });

  it('carries rounding into the next minute and degree instead of writing 60 seconds', () => {
    expect(toDms(89.99999999999)).toEqual([
      [90, 1],
      [0, 1],
      [0, 10000],
    ]);
    expect(toDms(10.5 - 1e-12)).toEqual([
      [10, 1],
      [30, 1],
      [0, 10000],
    ]);
  });
});

describe('changesFrom and countChanges', () => {
  const original: ExifFields = {
    dateTaken: '2019-12-31 23:59:58',
    make: 'OldMake',
    model: '',
    artist: 'A',
    copyright: '',
    description: '',
    latitude: '1',
    longitude: '2',
  };
  const present: JpegInfo['present'] = {
    dateTaken: true,
    make: true,
    model: false,
    artist: true,
    copyright: false,
    description: false,
    location: true,
  };

  it('lists only what differs, with removals as null', () => {
    const changes = changesFrom(
      original,
      { ...original, make: 'New', model: 'M', artist: 'A ', latitude: '1.5' },
      new Set(['dateTaken', 'copyright']),
      present,
    );
    expect(changes).toEqual({
      dateTaken: null,
      make: 'New',
      model: 'M',
      location: { latitude: '1.5', longitude: '2' },
    });
    expect(countChanges(changes)).toEqual({ set: 3, removed: 1 });
    expect(changesFrom(original, original, new Set(), present)).toEqual({});
    expect(changesFrom(original, original, new Set(['location']), present)).toEqual({
      location: null,
    });
  });
});

describe('reviewer probes', () => {
  // A photo as a phone or editor leaves it: JFIF, EXIF with a maker note and a thumbnail, an ICC
  // profile, XMP in a second APP1, Photoshop/IPTC, MPF, a comment, and progressive picture data.
  const thumb = bytes(SOI, DQT, SOF, DHT, SOS, SCAN, EOI);
  const makerNote = bytes('Nikon\0', [2, 0x10, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8], 'opaque');
  const rich: piexif.ExifDict = {
    ...CAMERA,
    Exif: { ...CAMERA.Exif, [piexif.ExifIFD.MakerNote]: bytesToBinary(makerNote) },
    '1st': { [piexif.ImageIFD.Orientation]: 6 },
    thumbnail: bytesToBinary(thumb),
  };
  const icc = bytes([0xff, 0xe2, 0, 20], 'ICC_PROFILE\0', [1, 1], 'abcd');
  const xmp = (body: string) => app1(bytes('http://ns.adobe.com/xap/1.0/\0', body));
  const iptc = bytes([0xff, 0xed, 0, 20], 'Photoshop 3.0\0', '8BIM');
  const mpf = bytes([0xff, 0xe2, 0, 14], 'MPF\0', [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]);
  const comment = bytes([0xff, 0xfe, 0, 9], 'hello\0\xff');
  const SOF2 = bytes([0xff, 0xc2], SOF.subarray(2));
  const progressive = (...app: Uint8Array[]) =>
    bytes(
      SOI,
      JFIF,
      ...app,
      icc,
      xmp('<x/>'),
      iptc,
      mpf,
      comment,
      DQT,
      SOF2,
      DHT,
      SOS,
      SCAN,
      DHT,
      SOS,
      SCAN,
      EOI,
    );

  it('rewrites only the EXIF segment of a full photo, keeping the maker note and thumbnail', async () => {
    const segment = exifSegment(rich);
    const before = progressive(segment);
    const out = await writeExif(before, { mode: 'edit', changes: { artist: 'Reviewer' } });
    expectOnlyExifChanged(before, out.bytes, segment.length);
    const loaded = piexif.load(bytesToBinary(out.bytes));
    expect(loaded.Exif?.[piexif.ExifIFD.MakerNote]).toBe(bytesToBinary(makerNote));
    expect(loaded.thumbnail).toBe(bytesToBinary(thumb));
    expect(loaded['1st']?.[piexif.ImageIFD.Orientation]).toBe(6);
    expect(await readBack(out.bytes)).toMatchObject({ Artist: 'Reviewer', Make: 'OldMake' });
    // Remove all: only the EXIF segment goes.
    const bare = await writeExif(before, { mode: 'remove-all', keepOrientation: false });
    expect(bare.bytes).toEqual(progressive());
  });

  it('writes GPS boundaries and zero with the right references, precisely', async () => {
    for (const [lat, lon, refs] of [
      ['-90', '-180', ['S', 'W']],
      ['90', '180', ['N', 'E']],
      ['0', '0', ['N', 'E']],
      ['-0', '-0.0', ['N', 'E']],
      ['-0.00001', '179.9999999', ['S', 'E']],
      ['48.8583701', '2.2944813', ['N', 'E']],
    ] as const) {
      const out = await writeExif(jpeg(), {
        mode: 'edit',
        changes: { location: { latitude: lat, longitude: lon } },
      });
      const read = await readBack(out.bytes);
      expect([read?.GPSLatitudeRef, read?.GPSLongitudeRef]).toEqual(refs);
      // Seconds are kept to 1/10,000: within half of that, 1.4e-8 degrees.
      expect(Math.abs(Number(read?.latitude) - Number(lat))).toBeLessThan(1.4e-8);
      expect(Math.abs(Number(read?.longitude) - Number(lon))).toBeLessThan(1.4e-8);
    }
    await expect(
      writeExif(jpeg(), {
        mode: 'edit',
        changes: { location: { latitude: '-90.0000001', longitude: '0' } },
      }),
    ).rejects.toThrow(s.badLatitude('-90.0000001'));
    await expect(
      writeExif(jpeg(), {
        mode: 'edit',
        changes: { location: { latitude: 'NaN', longitude: '0' } },
      }),
    ).rejects.toThrow(s.badLatitude('NaN'));
  });

  it('refuses impossible dates and keeps leap days', async () => {
    expect(parseDateTaken('2024-02-29 23:59:59')).toBe('2024:02:29 23:59:59');
    for (const bad of [
      '2023-02-29',
      '1900-02-29 00:00',
      '2024-04-31',
      '2024-13-01',
      '0000-01-01',
      '2024-01-01 24:00',
      '2024-01-01 12:60',
      '2024-01-01 12:00:60',
      '２０２４-01-01',
    ]) {
      expect(() => parseDateTaken(bad)).toThrow(s.badDate(bad));
    }
  });

  it('treats EXIF blocks whose IFDs point back at themselves as damaged, without hanging', async () => {
    const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24];
    // The Exif pointer leads back to IFD0, and the GPS pointer to itself through IFD0.
    for (const block of [
      rawExif([{ tag: 34665, type: 4, count: 1, value: u32(8) }]),
      rawExif([{ tag: 34853, type: 4, count: 1, value: u32(8) }]),
    ]) {
      const started = performance.now();
      const file = jpeg(block);
      expect((await openJpeg(file)).damaged).toBe(true);
      const out = await writeExif(file, { mode: 'edit', changes: { make: 'Safe' } });
      expect(await readBack(out.bytes)).toMatchObject({ Make: 'Safe' });
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });

  it('says when XMP in the photo also records a location, which this tool leaves as it is', async () => {
    const located = xmp(
      '<rdf:Description exif:GPSLatitude="48,51.5N" exif:GPSLongitude="2,17.7E"/>',
    );
    expect((await openJpeg(jpeg(exifSegment(CAMERA), located))).xmpLocation).toBe(true);
    expect((await openJpeg(jpeg(located))).xmpLocation).toBe(true);
    expect((await openJpeg(jpeg(exifSegment(CAMERA), xmp('<x/>')))).xmpLocation).toBe(false);
    expect((await openJpeg(jpeg())).xmpLocation).toBe(false);
  });
});

function bytesToBinary(data: Uint8Array): string {
  return String.fromCharCode(...data);
}
