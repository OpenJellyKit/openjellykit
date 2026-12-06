import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { detectContainer, metadataKinds, readMetadata, stripMetadata } from './index';
import { s } from './strings';
import {
  ASCII,
  buildJpeg,
  buildPng,
  buildTiff,
  buildWebp,
  concat,
  JPEG_SCAN,
  pngChunk,
  segment,
  vp8x,
  webpChunk,
  type TiffEntry,
} from './testing';
import { crc32, orientationOnlyTiff, readOrientation } from './tiff';

const IFD0: TiffEntry[] = [
  { tag: 0x010f, type: 'ascii', value: 'Canon' },
  { tag: 0x0110, type: 'ascii', value: 'Canon EOS R6' },
  { tag: 0x0112, type: 'short', value: [6] },
  { tag: 0x0131, type: 'ascii', value: 'Firmware 1.8.1' },
  { tag: 0x0132, type: 'ascii', value: '2024:05:01 10:20:30' },
  { tag: 0x013b, type: 'ascii', value: 'Zoë Ångström 東京' },
  { tag: 0x8298, type: 'ascii', value: '(c) 2024 Zoë' },
];
const EXIF: TiffEntry[] = [
  { tag: 0x9003, type: 'ascii', value: '2024:05:01 10:20:00' },
  { tag: 0xa431, type: 'ascii', value: '012345678901' },
  { tag: 0xa434, type: 'ascii', value: 'RF24-105mm F4 L IS USM' },
];
const GPS: TiffEntry[] = [
  { tag: 0x0001, type: 'ascii', value: 'N' },
  {
    tag: 0x0002,
    type: 'rational',
    value: [
      [51, 1],
      [30, 1],
      [264, 10],
    ],
  },
  { tag: 0x0003, type: 'ascii', value: 'W' },
  {
    tag: 0x0004,
    type: 'rational',
    value: [
      [0, 1],
      [7, 1],
      [396, 10],
    ],
  },
  { tag: 0x0006, type: 'rational', value: [[35, 1]] },
];
const FULL_TIFF = buildTiff({ ifd0: IFD0, exif: EXIF, gps: GPS });

const ICC = segment(0xe2, concat(ASCII('ICC_PROFILE\0'), Uint8Array.of(1, 1, 9, 9, 9)));
const XMP = segment(0xe1, ASCII('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>'));
const IPTC = segment(0xed, ASCII('Photoshop 3.0\0 8BIM'));
const COMMENT = segment(0xfe, ASCII('Taken at 12 Elm Street'));
const ADOBE = segment(0xee, ASCII('Adobe\0d\0\0\0\0\x01'));

function indexOf(haystack: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

const includes = (haystack: Uint8Array, needle: Uint8Array) => indexOf(haystack, needle) >= 0;

describe('detectContainer', () => {
  it('recognises each supported container by its signature', () => {
    expect(detectContainer(buildJpeg({}))).toBe('jpeg');
    expect(detectContainer(buildPng([]))).toBe('png');
    expect(detectContainer(buildWebp([vp8x(0)]))).toBe('webp');
    expect(detectContainer(FULL_TIFF)).toBe('tiff');
    expect(detectContainer(concat(Uint8Array.of(0, 0, 0, 24), ASCII('ftypheic')))).toBe('heic');
  });
  it('returns null for anything else, including empty input', () => {
    expect(detectContainer(new Uint8Array(0))).toBeNull();
    expect(detectContainer(ASCII('GIF89a'))).toBeNull();
    expect(detectContainer(ASCII('%PDF-1.7'))).toBeNull();
  });
});

describe('tiff helpers', () => {
  it('reads orientation in either byte order', () => {
    expect(readOrientation(FULL_TIFF)).toBe(6);
    expect(readOrientation(buildTiff({ ifd0: IFD0, little: true }))).toBe(6);
    expect(readOrientation(orientationOnlyTiff(8))).toBe(8);
    expect(readOrientation(buildTiff({ ifd0: [] }))).toBeNull();
  });
  it('survives hostile offsets', () => {
    const bad = buildTiff({ ifd0: IFD0 });
    new DataView(bad.buffer).setUint32(4, 0xfffffff0);
    expect(readOrientation(bad)).toBeNull();
    expect(readOrientation(new Uint8Array(3))).toBeNull();
  });
  it('computes the standard CRC-32 check value', () => {
    expect(crc32(ASCII('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('readMetadata', () => {
  it('reports place, device, times and owner from a JPEG', async () => {
    const meta = await readMetadata(buildJpeg({ tiff: FULL_TIFF, extra: [COMMENT] }));
    expect(meta.container).toBe('jpeg');
    expect(meta.gps?.latitude).toBeCloseTo(51.5073333, 6);
    expect(meta.gps?.longitude).toBeCloseTo(-0.1276667, 6);
    expect(meta.gps?.altitude).toBe(35);
    expect(meta.device).toEqual({
      make: 'Canon',
      model: 'Canon EOS R6',
      lens: 'RF24-105mm F4 L IS USM',
      software: 'Firmware 1.8.1',
      serial: '012345678901',
    });
    expect(meta.times.taken).toBe('2024:05:01 10:20:00');
    expect(meta.times.modified).toBe('2024:05:01 10:20:30');
    expect(meta.owner.artist).toBe('Zoë Ångström 東京');
    expect(meta.owner.copyright).toBe('(c) 2024 Zoë');
    expect(meta.orientation).toBe(6);
    expect(meta.blocks).toEqual(expect.arrayContaining(['exif', 'comment']));
    expect(meta.tags).toContainEqual({
      group: 'jpeg',
      name: 'Comment',
      value: 'Taken at 12 Elm Street',
    });
  });

  it('reads WebP through its EXIF chunk', async () => {
    const meta = await readMetadata(
      buildWebp([vp8x(0x08), webpChunk('VP8L', new Uint8Array(5)), webpChunk('EXIF', FULL_TIFF)]),
    );
    expect(meta.container).toBe('webp');
    expect(meta.device.model).toBe('Canon EOS R6');
    expect(meta.gps?.latitude).toBeCloseTo(51.5073333, 6);
    expect(meta.orientation).toBe(6);
  });

  it('reads PNG text chunks and the modification time', async () => {
    const meta = await readMetadata(
      buildPng([
        pngChunk('tEXt', ASCII('Author\0Sam Example')),
        pngChunk(
          'iTXt',
          concat(ASCII('Comment\0\0\0en\0\0'), new TextEncoder().encode('Ünïcode ✓')),
        ),
        pngChunk('tIME', Uint8Array.of(0x07, 0xe8, 5, 1, 10, 20, 30)),
      ]),
    );
    expect(meta.owner.artist).toBe('Sam Example');
    expect(meta.times.modified).toBe('2024-05-01 10:20:30');
    expect(meta.tags).toContainEqual({ group: 'png', name: 'Comment', value: 'Ünïcode ✓' });
    expect(meta.gps).toBeNull();
  });

  it('reports nothing for a clean file', async () => {
    const meta = await readMetadata(buildJpeg({ jfif: true }));
    expect(meta.gps).toBeNull();
    expect(meta.device.make).toBeNull();
    expect(meta.blocks).toEqual([]);
    expect(meta.hasThumbnail).toBe(false);
  });

  it('treats 0,0 coordinates as no location', async () => {
    const zero: TiffEntry[] = [
      { tag: 0x0001, type: 'ascii', value: 'N' },
      {
        tag: 0x0002,
        type: 'rational',
        value: [
          [0, 1],
          [0, 1],
          [0, 1],
        ],
      },
      { tag: 0x0003, type: 'ascii', value: 'E' },
      {
        tag: 0x0004,
        type: 'rational',
        value: [
          [0, 1],
          [0, 1],
          [0, 1],
        ],
      },
    ];
    const meta = await readMetadata(buildJpeg({ tiff: buildTiff({ ifd0: IFD0, gps: zero }) }));
    expect(meta.gps).toBeNull();
  });

  it('refuses files it cannot read', async () => {
    await expect(readMetadata(ASCII('not an image'))).rejects.toThrow(s.unsupported);
    await expect(readMetadata(buildJpeg({ tiff: FULL_TIFF }).subarray(0, 30))).rejects.toThrow(
      ToolError,
    );
  });
});

describe('stripMetadata: JPEG', () => {
  const original = buildJpeg({
    jfif: true,
    tiff: FULL_TIFF,
    extra: [ICC, XMP, IPTC, COMMENT, ADOBE, segment(0xe0, ASCII('JFXX\0\x10thumb'))],
    trailer: ASCII('SAMSUNG_TRAILER'),
  });

  it('removes every metadata block and keeps the picture bytes', async () => {
    const { bytes, removed, orientation } = stripMetadata(original, {
      keepOrientation: false,
      keepColorProfile: true,
    });
    expect(orientation).toBe(6);
    expect(removed).toEqual(
      expect.arrayContaining(['exif', 'xmp', 'iptc', 'comment', 'thumbnail', 'trailer']),
    );
    expect(includes(bytes, ASCII('Canon'))).toBe(false);
    expect(includes(bytes, ASCII('Elm Street'))).toBe(false);
    expect(includes(bytes, ASCII('SAMSUNG'))).toBe(false);
    expect(includes(bytes, ASCII('ICC_PROFILE'))).toBe(true);
    expect(includes(bytes, ASCII('Adobe'))).toBe(true);
    expect(includes(bytes, JPEG_SCAN)).toBe(true);
    expect(bytes.subarray(-2)).toEqual(Uint8Array.of(0xff, 0xd9));
    const after = await readMetadata(bytes);
    expect(after.gps).toBeNull();
    expect(after.device.make).toBeNull();
    expect(metadataKinds(bytes)).toEqual(['color']);
  });

  it('carries the orientation over in an EXIF block that holds nothing else', async () => {
    const { bytes } = stripMetadata(original, { keepOrientation: true, keepColorProfile: true });
    const after = await readMetadata(bytes);
    expect(after.orientation).toBe(6);
    expect(after.device.model).toBeNull();
    expect(after.gps).toBeNull();
    // Straight after the JFIF header.
    expect(bytes[20]).toBe(0xff);
    expect(bytes[21]).toBe(0xe1);
  });

  it('does not add an orientation block for an upright photo', () => {
    const upright = buildJpeg({
      tiff: buildTiff({ ifd0: [{ tag: 0x0112, type: 'short', value: [1] }] }),
    });
    const { bytes } = stripMetadata(upright, { keepOrientation: true, keepColorProfile: true });
    expect(includes(bytes, ASCII('Exif'))).toBe(false);
  });

  it('removes the colour profile when asked', () => {
    const { bytes, removed } = stripMetadata(original, {
      keepOrientation: false,
      keepColorProfile: false,
    });
    expect(includes(bytes, ASCII('ICC_PROFILE'))).toBe(false);
    expect(removed).toContain('color');
  });

  it('is idempotent and leaves a clean file unchanged', () => {
    const once = stripMetadata(original, { keepOrientation: true, keepColorProfile: true }).bytes;
    const twice = stripMetadata(once, { keepOrientation: true, keepColorProfile: true });
    expect(twice.bytes).toEqual(once);
    const clean = buildJpeg({ jfif: true });
    expect(stripMetadata(clean, { keepOrientation: true, keepColorProfile: true }).bytes).toEqual(
      clean,
    );
  });

  it('refuses a segment whose length runs past the end', () => {
    const broken = concat(Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff), ASCII('Exif'));
    expect(() => stripMetadata(broken, { keepOrientation: false, keepColorProfile: true })).toThrow(
      s.damaged,
    );
  });

  it('handles a large file quickly', () => {
    const big = buildJpeg({ tiff: FULL_TIFF });
    const scan = new Uint8Array(30 * 1024 * 1024).fill(0x55);
    const file = concat(
      big.subarray(0, big.length - 2 - JPEG_SCAN.length),
      scan,
      Uint8Array.of(0xff, 0xd9),
    );
    const started = performance.now();
    const { bytes } = stripMetadata(file, { keepOrientation: false, keepColorProfile: true });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(bytes.length).toBeLessThan(file.length);
  });
});

describe('stripMetadata: PNG', () => {
  const original = buildPng(
    [
      pngChunk('tEXt', ASCII('Author\0Sam')),
      pngChunk('tIME', new Uint8Array(7)),
      pngChunk('caBX', ASCII('c2pa')),
    ],
    [
      pngChunk('iCCP', ASCII('icc\0\0xx')),
      pngChunk('pHYs', new Uint8Array(9)),
      pngChunk('eXIf', FULL_TIFF),
      pngChunk('iTXt', ASCII('XML:com.adobe.xmp\0\0\0\0\0<x/>')),
    ],
  );

  it('removes text, time, EXIF, XMP and unknown chunks, keeping rendering chunks', () => {
    const { bytes, removed } = stripMetadata(original, {
      keepOrientation: false,
      keepColorProfile: true,
    });
    expect(removed).toEqual(expect.arrayContaining(['text', 'time', 'exif', 'xmp', 'other']));
    expect(includes(bytes, ASCII('Author'))).toBe(false);
    expect(includes(bytes, ASCII('caBX'))).toBe(false);
    expect(includes(bytes, ASCII('iCCP'))).toBe(true);
    expect(includes(bytes, ASCII('pHYs'))).toBe(true);
    expect(metadataKinds(bytes)).toEqual(['color']);
  });

  it('writes a valid eXIf chunk with the orientation before IDAT', async () => {
    const { bytes } = stripMetadata(original, { keepOrientation: true, keepColorProfile: false });
    const exifAt = indexOf(bytes, ASCII('eXIf'));
    expect(exifAt).toBeGreaterThan(8);
    expect(exifAt).toBeLessThan(indexOf(bytes, ASCII('IDAT')));
    const meta = await readMetadata(bytes);
    expect(meta.orientation).toBe(6);
    expect(meta.device.make).toBeNull();
    // Every chunk's CRC must still be right: re-stripping walks them without complaint.
    expect(() =>
      stripMetadata(bytes, { keepOrientation: true, keepColorProfile: true }),
    ).not.toThrow();
  });

  it('refuses a truncated chunk', () => {
    expect(() =>
      stripMetadata(original.subarray(0, 40), { keepOrientation: false, keepColorProfile: true }),
    ).toThrow(s.damaged);
  });
});

describe('stripMetadata: WebP', () => {
  const original = buildWebp([
    vp8x(0x20 | 0x10 | 0x08 | 0x04),
    webpChunk('ICCP', ASCII('profile')),
    webpChunk('ALPH', new Uint8Array(3)),
    webpChunk('VP8L', new Uint8Array(7)),
    webpChunk('EXIF', FULL_TIFF),
    webpChunk('XMP ', ASCII('<x:xmpmeta/>')),
  ]);

  it('removes EXIF and XMP and clears their flags', () => {
    const { bytes } = stripMetadata(original, { keepOrientation: false, keepColorProfile: true });
    expect(includes(bytes, ASCII('EXIF'))).toBe(false);
    expect(includes(bytes, ASCII('XMP '))).toBe(false);
    expect(bytes[20]).toBe(0x20 | 0x10);
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(bytes.length - 8);
    expect(metadataKinds(bytes)).toEqual(['color']);
  });

  it('can drop the colour profile and keep the orientation', async () => {
    const { bytes } = stripMetadata(original, { keepOrientation: true, keepColorProfile: false });
    expect(includes(bytes, ASCII('ICCP'))).toBe(false);
    expect(bytes[20]).toBe(0x10 | 0x08);
    const meta = await readMetadata(bytes);
    expect(meta.orientation).toBe(6);
    expect(meta.device.make).toBeNull();
  });

  it('leaves a simple WebP with no metadata as it was', () => {
    const simple = buildWebp([webpChunk('VP8 ', new Uint8Array(11))]);
    expect(stripMetadata(simple, { keepOrientation: true, keepColorProfile: true }).bytes).toEqual(
      simple,
    );
  });
});

describe('stripMetadata: other files', () => {
  it('refuses HEIC, TIFF and unknown files with a reason', () => {
    const options = { keepOrientation: true, keepColorProfile: true };
    expect(() => stripMetadata(FULL_TIFF, options)).toThrow(s.cannotStrip);
    expect(() =>
      stripMetadata(concat(Uint8Array.of(0, 0, 0, 24), ASCII('ftypheic')), options),
    ).toThrow(s.cannotStrip);
    expect(() => stripMetadata(new Uint8Array(0), options)).toThrow(s.unsupported);
  });
});
