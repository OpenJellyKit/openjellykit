import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  crc32,
  dpiToPpm,
  effectiveDpi,
  formatDpi,
  readDensity,
  setDpi,
  toDpi,
  MAX_DPI,
} from './logic';
import { s } from './strings';

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const be16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];
const le16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
const be32 = (v: number) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const le32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

function segment(marker: number, data: number[]): number[] {
  return [0xff, marker, ...be16(data.length + 2), ...data];
}

function jfif(units: number, x: number, y: number): number[] {
  return segment(0xe0, [...ascii('JFIF\0'), 1, 1, units, ...be16(x), ...be16(y), 0, 0]);
}

/** An EXIF block whose IFD0 holds XResolution, YResolution and (optionally) ResolutionUnit. */
function exif(little: boolean, x: [number, number], y: [number, number], unit: number | null) {
  const w16 = little ? le16 : be16;
  const w32 = little ? le32 : be32;
  const count = unit === null ? 2 : 3;
  const ifdSize = 2 + count * 12 + 4;
  const valuesAt = 8 + ifdSize;
  const entries = [
    ...w16(0x011a),
    ...w16(5),
    ...w32(1),
    ...w32(valuesAt),
    ...w16(0x011b),
    ...w16(5),
    ...w32(1),
    ...w32(valuesAt + 8),
    ...(unit === null ? [] : [...w16(0x0128), ...w16(3), ...w32(1), ...w16(unit), 0, 0]),
  ];
  const tiff = [
    ...ascii(little ? 'II' : 'MM'),
    ...w16(42),
    ...w32(8),
    ...w16(count),
    ...entries,
    ...w32(0),
    ...w32(x[0]),
    ...w32(x[1]),
    ...w32(y[0]),
    ...w32(y[1]),
  ];
  return segment(0xe1, [...ascii('Exif\0\0'), ...tiff]);
}

/** Enough of a JPEG for its headers: the scan data is a fixed pattern to check is untouched. */
const SCAN = [0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9];
function jpeg(...segments: number[][]): Uint8Array {
  return Uint8Array.from([0xff, 0xd8, ...segments.flat(), ...SCAN]);
}

function chunk(type: string, data: number[]): number[] {
  const body = Uint8Array.from([...ascii(type), ...data]);
  return [...be32(data.length), ...body, ...be32(crc32(body))];
}
const IHDR = chunk('IHDR', [...be32(1), ...be32(1), 8, 6, 0, 0, 0]);
const IDAT = chunk('IDAT', [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]);
const IEND = chunk('IEND', []);
function png(...chunks: number[][]): Uint8Array {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);
}

function chunkCrcsValid(bytes: Uint8Array): boolean {
  let pos = 8;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (pos < bytes.length) {
    const length = view.getUint32(pos);
    if (view.getUint32(pos + 8 + length) !== crc32(bytes, pos + 4, pos + 8 + length)) return false;
    pos += 12 + length;
  }
  return true;
}

const tail = (bytes: Uint8Array) => Array.from(bytes.subarray(bytes.length - SCAN.length));

describe('crc32', () => {
  it('matches the published check value and a known PNG chunk', () => {
    expect(crc32(Uint8Array.from(ascii('123456789')))).toBe(0xcbf43926);
    expect(crc32(Uint8Array.from(ascii('IEND')))).toBe(0xae426082);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('JPEG', () => {
  it('reads and rewrites a JFIF header in place', () => {
    const input = jpeg(jfif(1, 72, 72));
    expect(readDensity(input).jfif).toEqual({ unit: 'inch', x: 72, y: 72 });
    const { bytes, changed } = setDpi(input, 300);
    expect(changed).toEqual(['jfif']);
    expect(bytes.length).toBe(input.length);
    expect(readDensity(bytes).jfif).toEqual({ unit: 'inch', x: 300, y: 300 });
    expect(tail(bytes)).toEqual(SCAN);
    // The input is never changed.
    expect(readDensity(input).jfif?.x).toBe(72);
  });

  it('turns an aspect-ratio-only JFIF header into inches', () => {
    const input = jpeg(jfif(0, 1, 1));
    expect(effectiveDpi(readDensity(input))).toBeNull();
    const { bytes } = setDpi(input, 96);
    expect(effectiveDpi(readDensity(bytes))).toEqual({ x: 96, y: 96 });
  });

  it('reads dots per centimetre as DPI', () => {
    expect(toDpi({ unit: 'cm', x: 118, y: 118 })).toEqual({ x: 299.72, y: 299.72 });
  });

  it('updates EXIF resolution in both byte orders, and JFIF beside it', () => {
    for (const little of [true, false]) {
      const input = jpeg(jfif(1, 72, 72), exif(little, [72, 1], [72, 1], 2));
      const before = readDensity(input);
      expect(before.exif).toEqual({ unit: 'inch', x: 72, y: 72 });
      const { bytes, changed } = setDpi(input, 600);
      expect(changed).toEqual(['exif', 'jfif']);
      const after = readDensity(bytes);
      expect(after.exif).toEqual({ unit: 'inch', x: 600, y: 600 });
      expect(after.jfif).toEqual({ unit: 'inch', x: 600, y: 600 });
      expect(bytes.length).toBe(input.length);
      expect(tail(bytes)).toEqual(SCAN);
    }
  });

  it('switches an EXIF unit of centimetres to inches', () => {
    const input = jpeg(exif(false, [118, 1], [118, 1], 3));
    expect(effectiveDpi(readDensity(input))).toEqual({ x: 299.72, y: 299.72 });
    const { bytes, changed } = setDpi(input, 300);
    expect(changed).toEqual(['exif']);
    expect(readDensity(bytes).exif).toEqual({ unit: 'inch', x: 300, y: 300 });
    // EXIF carries the value, so no JFIF header is added.
    expect(readDensity(bytes).jfif).toBeNull();
  });

  it('takes inches when EXIF has no unit tag, as TIFF says', () => {
    const input = jpeg(exif(true, [144, 2], [72, 1], null));
    expect(readDensity(input).exif).toEqual({ unit: 'inch', x: 72, y: 72 });
  });

  it('adds a JFIF header right after SOI when there is nothing to change', () => {
    const input = jpeg(segment(0xfe, ascii('a comment')));
    expect(effectiveDpi(readDensity(input))).toBeNull();
    const { bytes, changed } = setDpi(input, 150);
    expect(changed).toEqual(['jfif-added']);
    expect(bytes.length).toBe(input.length + 18);
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect(readDensity(bytes).jfif).toEqual({ unit: 'inch', x: 150, y: 150 });
    expect(tail(bytes)).toEqual(SCAN);
  });

  it('ignores an EXIF block it cannot read and still sets JFIF', () => {
    const broken = segment(0xe1, [...ascii('Exif\0\0'), ...ascii('XX'), 0, 42, 0, 0, 0, 8, 0, 0]);
    const { bytes, changed } = setDpi(jpeg(broken), 300);
    expect(changed).toEqual(['jfif-added']);
    expect(effectiveDpi(readDensity(bytes))).toEqual({ x: 300, y: 300 });
  });

  it('refuses EXIF offsets that point outside the block', () => {
    const block = exif(true, [72, 1], [72, 1], 2);
    // Point XResolution's value far past the end.
    const at = 4 + 6 + 8 + 2 + 8;
    block.splice(at, 4, ...le32(0xffff));
    const info = readDensity(jpeg(block));
    expect(info.exif).toBeNull();
  });

  it('refuses a JPEG whose segment lengths run past the end', () => {
    const bad = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 1, 2]);
    expect(() => setDpi(bad, 300)).toThrow(s.damagedJpeg);
    const zero = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    expect(() => readDensity(zero)).toThrow(s.damagedJpeg);
    const cut = Uint8Array.from([0xff, 0xd8, 0xff]);
    expect(() => readDensity(cut)).toThrow(s.damagedJpeg);
  });
});

describe('PNG', () => {
  it('adds pHYs before the first IDAT', () => {
    const input = png(IHDR, IDAT, IEND);
    expect(readDensity(input).png).toBeNull();
    const { bytes, changed } = setDpi(input, 300);
    expect(changed).toEqual(['phys-added']);
    expect(bytes.length).toBe(input.length + 21);
    expect(chunkCrcsValid(bytes)).toBe(true);
    expect(readDensity(bytes).png).toEqual({ unit: 'metre', x: 11811, y: 11811 });
    expect(effectiveDpi(readDensity(bytes))).toEqual({ x: 300, y: 300 });
    const text = String.fromCharCode(...bytes);
    expect(text.indexOf('pHYs')).toBeLessThan(text.indexOf('IDAT'));
    expect(Array.from(bytes.subarray(bytes.length - IDAT.length - IEND.length))).toEqual([
      ...IDAT,
      ...IEND,
    ]);
  });

  it('rewrites an existing pHYs in place with a fresh CRC', () => {
    const input = png(IHDR, chunk('pHYs', [...be32(2835), ...be32(2835), 1]), IDAT, IEND);
    expect(effectiveDpi(readDensity(input))).toEqual({ x: 72.01, y: 72.01 });
    const { bytes, changed } = setDpi(input, 96);
    expect(changed).toEqual(['phys']);
    expect(bytes.length).toBe(input.length);
    expect(chunkCrcsValid(bytes)).toBe(true);
    expect(readDensity(bytes).png).toEqual({ unit: 'metre', x: 3780, y: 3780 });
  });

  it('replaces a pHYs of the wrong length', () => {
    const input = png(IHDR, chunk('pHYs', [1, 2, 3]), IDAT, IEND);
    const { bytes } = setDpi(input, 72);
    expect(chunkCrcsValid(bytes)).toBe(true);
    expect(String.fromCharCode(...bytes).split('pHYs').length).toBe(2);
    expect(effectiveDpi(readDensity(bytes))).toEqual({ x: 72.01, y: 72.01 });
  });

  it('reads pHYs from the start of a large PNG, as the file list does', () => {
    const bigIdat = chunk(
      'IDAT',
      Array.from({ length: 4096 }, () => 0x55),
    );
    const input = png(IHDR, chunk('pHYs', [...be32(11811), ...be32(11811), 1]), bigIdat, IEND);
    const head = input.subarray(0, 200);
    expect(effectiveDpi(readDensity(head))).toEqual({ x: 300, y: 300 });
  });

  it('moves a pHYs found after the image data, where readers ignore it, in front of it', () => {
    const late = chunk('pHYs', [...be32(2835), ...be32(2835), 1]);
    const input = png(IHDR, IDAT, late, IEND);
    const { bytes } = setDpi(input, 300);
    expect(chunkCrcsValid(bytes)).toBe(true);
    expect(String.fromCharCode(...bytes).split('pHYs').length).toBe(2);
    expect(effectiveDpi(readDensity(bytes))).toEqual({ x: 300, y: 300 });
  });

  it('converts DPI to pixels per metre the way PNG counts', () => {
    expect(dpiToPpm(72)).toBe(2835);
    expect(dpiToPpm(300)).toBe(11811);
    expect(dpiToPpm(MAX_DPI)).toBe(2580118);
  });

  it('refuses damaged or empty PNGs', () => {
    const cut = png(IHDR).subarray(0, 20);
    expect(() => setDpi(cut, 300)).toThrow(s.damagedPng);
    const lying = png([...be32(0x7fffffff), ...ascii('IDAT')]);
    expect(() => setDpi(lying, 300)).toThrow(s.damagedPng);
    expect(() => setDpi(png(IHDR, IEND), 300)).toThrow(s.noImageData);
  });
});

describe('input checks', () => {
  it('refuses other formats and empty files', () => {
    expect(() => setDpi(Uint8Array.from(ascii('GIF89a')), 300)).toThrow(s.notSupported);
    expect(() => readDensity(new Uint8Array())).toThrow(s.notSupported);
  });

  it('refuses a DPI out of range, and rounds a fractional one', () => {
    const input = jpeg(jfif(1, 72, 72));
    for (const bad of [0, -5, 65536, Number.NaN, Infinity]) {
      expect(() => setDpi(input, bad)).toThrow(ToolError);
      expect(() => setDpi(input, bad)).toThrow(s.outOfRange(1, 65535));
    }
    expect(readDensity(setDpi(input, 299.6).bytes).jfif?.x).toBe(300);
    expect(readDensity(setDpi(input, MAX_DPI).bytes).jfif?.x).toBe(65535);
  });

  it('handles a large file without copying the picture more than once', () => {
    const big = new Uint8Array(8 * 1024 * 1024).fill(0x55);
    const input = new Uint8Array(big.length + 40);
    input.set(jpeg(jfif(1, 72, 72)).subarray(0, 20));
    input.set([0xff, 0xda, 0, 2], 20);
    input.set(big, 24);
    const { bytes } = setDpi(input, 300);
    expect(bytes[24 + 1000]).toBe(0x55);
    expect(readDensity(bytes).jfif?.x).toBe(300);
  });

  it('formats DPI for display', () => {
    expect(formatDpi(300)).toBe('300');
    expect(formatDpi(299.996)).toBe('300');
    expect(formatDpi(72.01)).toBe('72.01');
  });
});
