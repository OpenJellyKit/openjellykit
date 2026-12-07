import * as fflate from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  drawnSize,
  multiply,
  scanContent,
  IDENTITY,
  type Matrix,
  type ScanHost,
} from './content-scan';
import { inflateCapped } from './inflate';
import { readJpegInfo } from './jpeg-info';
import { encodedLength, rowBytes, undoPredictor } from './predictor';
import { downscale, fromRgba, toRgba } from './resample';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new TextEncoder().encode(text);

describe('undoPredictor', () => {
  const gray = (columns: number) => ({ predictor: 15, colors: 1, bitsPerComponent: 8, columns });

  it('passes predictor 1 through, trimmed to the rows asked for', () => {
    const params = { predictor: 1, colors: 1, bitsPerComponent: 8, columns: 2 };
    expect(undoPredictor(bytes(1, 2, 3, 4, 5), params, 2)).toEqual(bytes(1, 2, 3, 4));
    expect(undoPredictor(bytes(1, 2, 3), params, 2)).toBeNull();
  });

  it('undoes each PNG filter (known answers worked by hand)', () => {
    // Row 1 None: 10 20 30. Row 2 Sub: 1 2 3 -> 1 3 6. Row 3 Up: 1 1 1 -> 2 4 7.
    // Row 4 Average: 4 4 4 -> 4+floor((0+2)/2)=5, 4+floor((5+4)/2)=8, 4+floor((8+7)/2)=11.
    // Row 5 Paeth: 1 1 1 -> left 0 up 5 upLeft 0 picks up: 6; left 6 up 8 upLeft 5 -> p=9,
    //   |9-6|=3 |9-8|=1 |9-5|=4 picks up: 9; left 9 up 11 upLeft 8 -> p=12 picks up: 12.
    const data = bytes(0, 10, 20, 30, 1, 1, 2, 3, 2, 1, 1, 1, 3, 4, 4, 4, 4, 1, 1, 1);
    expect(undoPredictor(data, gray(3), 5)).toEqual(
      bytes(10, 20, 30, 1, 3, 6, 2, 4, 7, 5, 8, 11, 6, 9, 12),
    );
  });

  it('wraps modulo 256', () => {
    expect(undoPredictor(bytes(1, 200, 100), gray(2), 1)).toEqual(bytes(200, 44));
  });

  it('uses the bytes per pixel of RGB data for Sub', () => {
    const params = { predictor: 11, colors: 3, bitsPerComponent: 8, columns: 2 };
    expect(undoPredictor(bytes(1, 10, 20, 30, 1, 2, 3), params, 1)).toEqual(
      bytes(10, 20, 30, 11, 22, 33),
    );
  });

  it('undoes TIFF predictor 2 for 8-bit samples only', () => {
    const params = { predictor: 2, colors: 1, bitsPerComponent: 8, columns: 3 };
    expect(undoPredictor(bytes(5, 1, 1, 9, 255, 2), params, 2)).toEqual(bytes(5, 6, 7, 9, 8, 10));
    expect(undoPredictor(bytes(5, 1), { ...params, bitsPerComponent: 4 }, 1)).toBeNull();
  });

  it('refuses short data, unknown row filters and unknown predictors', () => {
    expect(undoPredictor(bytes(0, 1, 2), gray(3), 1)).toBeNull();
    expect(undoPredictor(bytes(7, 1, 2, 3), gray(3), 1)).toBeNull();
    expect(undoPredictor(bytes(0, 1, 2, 3), { ...gray(3), predictor: 5 }, 1)).toBeNull();
    // Huge claimed dimensions with short input must return null before allocating.
    expect(undoPredictor(bytes(0, 1), gray(1_000_000), 1_000_000)).toBeNull();
    expect(undoPredictor(bytes(0, 1), { ...gray(1_000_000), predictor: 99 }, 1_000_000)).toBeNull();
  });

  it('measures rows', () => {
    expect(rowBytes({ predictor: 15, colors: 3, bitsPerComponent: 8, columns: 10 })).toBe(30);
    expect(rowBytes({ predictor: 15, colors: 1, bitsPerComponent: 1, columns: 10 })).toBe(2);
    expect(encodedLength({ predictor: 15, colors: 3, bitsPerComponent: 8, columns: 10 }, 4)).toBe(
      124,
    );
    expect(encodedLength({ predictor: 1, colors: 3, bitsPerComponent: 8, columns: 10 }, 4)).toBe(
      120,
    );
  });
});

describe('downscale', () => {
  it('averages 2 x 2 blocks exactly', () => {
    const source = {
      width: 4,
      height: 2,
      channels: 1 as const,
      data: bytes(0, 100, 10, 30, 200, 100, 50, 70),
    };
    expect(downscale(source, 2, 1).data).toEqual(bytes(100, 40));
  });

  it('weighs partly covered pixels by the share covered', () => {
    const source = { width: 3, height: 1, channels: 1 as const, data: bytes(0, 90, 180) };
    expect(downscale(source, 2, 1).data).toEqual(bytes(30, 150));
  });

  it('keeps channels apart', () => {
    const source = {
      width: 2,
      height: 1,
      channels: 3 as const,
      data: bytes(255, 0, 10, 255, 100, 20),
    };
    expect(downscale(source, 1, 1).data).toEqual(bytes(255, 50, 15));
  });

  it('keeps a flat colour flat at any ratio', () => {
    const data = new Uint8Array(97 * 61 * 3).fill(77);
    const out = downscale({ width: 97, height: 61, channels: 3, data }, 13, 7);
    expect(out.width).toBe(13);
    expect(new Set(out.data)).toEqual(new Set([77]));
  });

  it('returns the source unchanged at the same size, and reduces to one pixel', () => {
    const source = { width: 2, height: 2, channels: 1 as const, data: bytes(0, 255, 255, 0) };
    expect(downscale(source, 2, 2)).toBe(source);
    expect(downscale(source, 1, 1).data).toEqual(bytes(128));
  });

  it('never enlarges', () => {
    const source = { width: 2, height: 2, channels: 1 as const, data: bytes(0, 0, 0, 0) };
    expect(() => downscale(source, 3, 2)).toThrow(RangeError);
    expect(() => downscale(source, 0, 2)).toThrow(RangeError);
  });

  it('downscales in linear light without darkening edges and round-trips every flat value', () => {
    const checker = { width: 2, height: 2, channels: 1 as const, data: bytes(0, 255, 255, 0) };
    // Half linear intensity in sRGB is ~188 (not 128).
    expect(downscale(checker, 1, 1, { linearLight: true }).data[0]).toBeGreaterThanOrEqual(186);
    expect(downscale(checker, 1, 1, { linearLight: true }).data[0]).toBeLessThanOrEqual(189);

    for (let value = 0; value <= 255; value += 1) {
      const flat = {
        width: 4,
        height: 4,
        channels: 1 as const,
        data: new Uint8Array(16).fill(value),
      };
      expect(downscale(flat, 2, 2, { linearLight: true }).data[0]).toBe(value);
    }

    const rgb = {
      width: 2,
      height: 1,
      channels: 3 as const,
      data: bytes(0, 128, 255, 255, 128, 255),
    };
    const out = downscale(rgb, 1, 1, { linearLight: true }).data;
    expect(out[0]).toBeGreaterThanOrEqual(186);
    expect(out[1]).toBe(128);
    expect(out[2]).toBe(255);
  });
});

describe('RGBA conversion', () => {
  it('round-trips gray and RGB', () => {
    const gray = { width: 2, height: 1, channels: 1 as const, data: bytes(7, 250) };
    const rgba = toRgba(gray);
    expect([...rgba]).toEqual([7, 7, 7, 255, 250, 250, 250, 255]);
    expect(fromRgba(rgba, 2, 1, 1).data).toEqual(bytes(7, 250));
    const rgb = { width: 1, height: 1, channels: 3 as const, data: bytes(1, 2, 3) };
    expect(fromRgba(toRgba(rgb), 1, 1, 3).data).toEqual(bytes(1, 2, 3));
  });
});

/** A JPEG made of markers only: enough for readJpegInfo. */
function jpegHeader(
  options: {
    marker?: number;
    width?: number;
    height?: number;
    components?: number;
    exif?: Uint8Array;
  } = {},
): Uint8Array {
  const { marker = 0xc0, width = 640, height = 480, components = 3 } = options;
  const parts: number[] = [0xff, 0xd8];
  if (options.exif) {
    const length = options.exif.length + 8;
    parts.push(
      0xff,
      0xe1,
      length >> 8,
      length & 0xff,
      0x45,
      0x78,
      0x69,
      0x66,
      0,
      0,
      ...options.exif,
    );
  }
  const frameLength = 8 + components * 3;
  parts.push(0xff, marker, frameLength >> 8, frameLength & 0xff, 8, height >> 8, height & 0xff);
  parts.push(width >> 8, width & 0xff, components);
  for (let c = 0; c < components; c += 1) parts.push(c + 1, 0x11, 0);
  parts.push(0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9);
  return new Uint8Array(parts);
}

/** A TIFF block holding only an orientation tag. */
function exif(orientation: number, little: boolean): Uint8Array {
  const out = new Uint8Array(26);
  const view = new DataView(out.buffer);
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  view.setUint16(8, 1, little);
  view.setUint16(10, 0x0112, little);
  view.setUint16(12, 3, little);
  view.setUint32(14, 1, little);
  view.setUint16(18, orientation, little);
  return out;
}

describe('readJpegInfo', () => {
  it('reads the frame of a baseline JPEG', () => {
    expect(readJpegInfo(jpegHeader())).toEqual({
      width: 640,
      height: 480,
      precision: 8,
      components: 3,
      common: true,
      orientation: 0,
    });
  });

  it('accepts progressive and gray frames and flags uncommon coding', () => {
    expect(readJpegInfo(jpegHeader({ marker: 0xc2, components: 1 }))).toMatchObject({
      common: true,
      components: 1,
    });
    expect(readJpegInfo(jpegHeader({ marker: 0xc9 }))?.common).toBe(false);
    expect(readJpegInfo(jpegHeader({ marker: 0xc3 }))?.common).toBe(false);
  });

  it('finds the EXIF orientation in either byte order', () => {
    expect(readJpegInfo(jpegHeader({ exif: exif(6, true) }))?.orientation).toBe(6);
    expect(readJpegInfo(jpegHeader({ exif: exif(3, false) }))?.orientation).toBe(3);
  });

  it('skips fill bytes before a marker', () => {
    const plain = jpegHeader();
    const filled = new Uint8Array([0xff, 0xd8, 0xff, 0xff, ...plain.subarray(2)]);
    expect(readJpegInfo(filled)?.width).toBe(640);
  });

  it('returns null for what is not a JPEG, or is cut short', () => {
    expect(readJpegInfo(new Uint8Array())).toBeNull();
    expect(readJpegInfo(ascii('%PDF-1.7'))).toBeNull();
    expect(readJpegInfo(jpegHeader().subarray(0, 8))).toBeNull();
    expect(readJpegInfo(bytes(0xff, 0xd8, 0xff, 0xc0, 0, 1))).toBeNull();
    expect(readJpegInfo(bytes(0xff, 0xd8, 0xff, 0xff, 0xff, 0xff))).toBeNull();
    expect(readJpegInfo(bytes(0xff, 0xd8, 0xff, 0xff, 0xff, 0xc0))).toBeNull();
  });
});

describe('inflateCapped', () => {
  it('inflates valid zlib data within cap and rejects overflow or negative caps', () => {
    const sample = ascii('hello pdf recompress '.repeat(20));
    const compressed = fflate.zlibSync(sample);
    expect(inflateCapped(fflate, compressed, sample.length)).toEqual(sample);
    expect(inflateCapped(fflate, compressed, sample.length - 1)).toBeNull();
    expect(inflateCapped(fflate, compressed, -1)).toBeNull();
  });

  it('rejects RFC 1950 FDICT preset-dictionary zlib headers and truncated streams', () => {
    const rawDeflate = fflate.deflateSync(ascii('hello'));
    // CMF = 0x78, FLG = 0xBB has FDICT bit (0x20) set and valid FCHECK ((0x78*256 + 0xBB) % 31 === 0).
    const withDict = new Uint8Array([0x78, 0xbb, 0x01, 0x02, 0x03, 0x04, ...rawDeflate]);
    expect(inflateCapped(fflate, withDict, 1024)).toBeNull();
    expect(inflateCapped(fflate, bytes(0x78, 0x9c), 1024)).toBeNull();
    expect(inflateCapped(fflate, rawDeflate.subarray(0, 2), 1024)).toBeNull();
  });
});

describe('content scanning', () => {
  type Seen = { key: string; width: number; height: number };
  function scan(
    content: string,
    xobjects: Record<string, { form?: string; matrix?: Matrix }> = { Im1: {} },
    budget?: { tokens: number },
  ): { reliable: boolean; seen: Seen[] } {
    const seen: Seen[] = [];
    const host: ScanHost<string, string> = {
      xobject(name) {
        const target = xobjects[name];
        if (!target) return null;
        if (target.form === undefined) return { kind: 'image', key: name };
        return {
          kind: 'form',
          key: name,
          content: ascii(target.form),
          matrix: target.matrix ?? IDENTITY,
          resources: null,
        };
      },
      image(key, width, height) {
        seen.push({
          key,
          width: Math.round(width * 1000) / 1000,
          height: Math.round(height * 1000) / 1000,
        });
      },
    };
    const reliable = scanContent(ascii(content), 'page', IDENTITY, host, budget);
    return { reliable, seen };
  }

  it('multiplies matrices in the PDF order', () => {
    const scale: Matrix = [2, 0, 0, 3, 0, 0];
    const move: Matrix = [1, 0, 0, 1, 10, 20];
    expect(multiply(move, scale)).toEqual([2, 0, 0, 3, 20, 60]);
    expect(multiply(scale, move)).toEqual([2, 0, 0, 3, 10, 20]);
    expect(drawnSize([0, 50, -80, 0, 0, 0])).toEqual({ width: 50, height: 80 });
  });

  it('measures an image placed by cm', () => {
    expect(scan('q 144 0 0 72 36 36 cm /Im1 Do Q').seen).toEqual([
      { key: 'Im1', width: 144, height: 72 },
    ]);
  });

  it('concatenates nested cm and restores on Q', () => {
    const { seen } = scan(
      'q 2 0 0 2 0 0 cm q 50 0 0 25 0 0 cm /Im1 Do Q 10 0 0 10 0 0 cm /Im1 Do Q /Im1 Do',
    );
    expect(seen).toEqual([
      { key: 'Im1', width: 100, height: 50 },
      { key: 'Im1', width: 20, height: 20 },
      { key: 'Im1', width: 1, height: 1 },
    ]);
  });

  it('measures a rotated placement along the image axes', () => {
    expect(scan('0 100 -40 0 0 0 cm /Im1 Do').seen).toEqual([
      { key: 'Im1', width: 100, height: 40 },
    ]);
  });

  it('is not fooled by strings, comments, arrays or dictionaries', () => {
    const content =
      'BT (9 0 0 9 0 0 cm /Im1 Do \\) still a string (nested)) Tj [(a) -20 (b)] TJ ET\n' +
      '% 5 0 0 5 0 0 cm /Im1 Do\n/P <</MCID 0>> BDC <48656c6c6f> Tj EMC 30 0 0 30 0 0 cm /Im1 Do';
    const result = scan(content);
    expect(result.reliable).toBe(true);
    expect(result.seen).toEqual([{ key: 'Im1', width: 30, height: 30 }]);
  });

  it('skips inline images, binary data included', () => {
    const content = 'q BI /W 2 /H 2 /BPC 8 /CS /G ID \x00cm Do\xffEIx EI Q 7 0 0 7 0 0 cm /Im1 Do';
    expect(scan(content)).toEqual({ reliable: true, seen: [{ key: 'Im1', width: 7, height: 7 }] });
  });

  it('follows forms through their matrix', () => {
    const result = scan('3 0 0 3 0 0 cm /Fm1 Do', {
      Im1: {},
      Fm1: { form: '10 0 0 10 0 0 cm /Im1 Do', matrix: [2, 0, 0, 2, 5, 5] },
    });
    expect(result.seen).toEqual([{ key: 'Im1', width: 60, height: 60 }]);
  });

  it('stops at forms that draw themselves, without hanging', () => {
    const result = scan('/Fm1 Do', {
      Im1: {},
      Fm1: { form: '/Fm2 Do 4 0 0 4 0 0 cm /Im1 Do' },
      Fm2: { form: '/Fm1 Do' },
    });
    expect(result).toEqual({ reliable: true, seen: [{ key: 'Im1', width: 4, height: 4 }] });
  });

  it('ignores unknown names and an unbalanced Q', () => {
    expect(scan('Q Q /Nope Do 5 0 0 5 0 0 cm /Im1 Do')).toEqual({
      reliable: true,
      seen: [{ key: 'Im1', width: 5, height: 5 }],
    });
  });

  it('reports itself unreliable on a malformed cm, an unterminated string or inline image', () => {
    expect(scan('1 0 0 cm /Im1 Do').reliable).toBe(false);
    expect(scan('/A cm').reliable).toBe(false);
    expect(scan('(never closed /Im1 Do').reliable).toBe(false);
    expect(scan('BI /W 1 ID abc').reliable).toBe(false);
    expect(scan('Do').reliable).toBe(false);
  });

  it('keeps what it saw before giving up', () => {
    const result = scan('2 0 0 2 0 0 cm /Im1 Do ) junk');
    expect(result).toEqual({ reliable: false, seen: [{ key: 'Im1', width: 2, height: 2 }] });
  });

  it('gives up on a hostile amount of work instead of running on', () => {
    const content = 'q Q '.repeat(5000) + '/Im1 Do';
    expect(scan(content, { Im1: {} }, { tokens: 1000 }).reliable).toBe(false);
    const deep = scan(
      '/F0 Do',
      Object.fromEntries(
        Array.from({ length: 40 }, (_, i) => [`F${i}`, { form: `/F${i + 1} Do` }]),
      ),
    );
    expect(deep.reliable).toBe(false);
  });

  it('copes with a very long token', () => {
    const content = `/${'A'.repeat(100_000)} Do ${'x'.repeat(100_000)} 2 0 0 2 0 0 cm /Im1 Do`;
    expect(scan(content).seen).toEqual([{ key: 'Im1', width: 2, height: 2 }]);
  });
});
