import { defaultValues } from '@/lib/fields';
import { describe, expect, it } from 'vitest';
import { buildIco, chosenSizes, halvingSteps, outputName, placement } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const none: Options = {
  ...base,
  s16: false,
  s24: false,
  s32: false,
  s48: false,
  s64: false,
  s128: false,
  s256: false,
};

/** A PNG signature followed by filler bytes: buildIco checks only the signature. */
function fakePng(length: number, fill: number): Uint8Array {
  const bytes = new Uint8Array(length).fill(fill);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  return bytes;
}

/** An independent reader of the ICO directory, written from the format description. */
function readIco(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);
  return {
    reserved: view.getUint16(0, true),
    type: view.getUint16(2, true),
    entries: Array.from({ length: count }, (_, i) => {
      const at = 6 + 16 * i;
      return {
        width: view.getUint8(at) || 256,
        height: view.getUint8(at + 1) || 256,
        planes: view.getUint16(at + 4, true),
        bits: view.getUint16(at + 6, true),
        length: view.getUint32(at + 8, true),
        offset: view.getUint32(at + 12, true),
      };
    }),
  };
}

describe('chosenSizes', () => {
  it('lists the sizes switched on, smallest first', () => {
    expect(chosenSizes(base)).toEqual([16, 32, 48, 256]);
    expect(chosenSizes({ ...none, s256: true, s24: true })).toEqual([24, 256]);
  });

  it('refuses when none is chosen', () => {
    expect(() => chosenSizes(none)).toThrow('Choose at least one icon size.');
  });
});

describe('buildIco', () => {
  it('writes the exact header and directory for one 16 px image', () => {
    const png = fakePng(10, 0xaa);
    const ico = buildIco([{ size: 16, png }]);
    expect(Array.from(ico.subarray(0, 22))).toEqual([
      0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 10, 0, 0, 0, 22, 0, 0, 0,
    ]);
    expect(ico.subarray(22)).toEqual(png);
  });

  it('sorts images, writes 256 as 0 and lays the data out back to back', () => {
    const big = fakePng(300, 1);
    const small = fakePng(20, 2);
    const mid = fakePng(50, 3);
    const ico = buildIco([
      { size: 256, png: big },
      { size: 16, png: small },
      { size: 48, png: mid },
    ]);
    const parsed = readIco(ico);
    expect(parsed.reserved).toBe(0);
    expect(parsed.type).toBe(1);
    expect(parsed.entries.map((e) => [e.width, e.height, e.length, e.offset])).toEqual([
      [16, 16, 20, 54],
      [48, 48, 50, 74],
      [256, 256, 300, 124],
    ]);
    expect(ico[6 + 32]).toBe(0);
    expect(parsed.entries.every((e) => e.planes === 1 && e.bits === 32)).toBe(true);
    expect(ico.length).toBe(124 + 300);
    for (const [entry, png] of [
      [parsed.entries[0], small],
      [parsed.entries[2], big],
    ] as const) {
      expect(ico.subarray(entry!.offset, entry!.offset + entry!.length)).toEqual(png);
    }
  });

  it('refuses no images, bad sizes and data that is not PNG', () => {
    expect(() => buildIco([])).toThrow('Choose at least one icon size.');
    for (const size of [0, 257, 1.5]) {
      expect(() => buildIco([{ size, png: fakePng(8, 0) }])).toThrow(
        'Icon sizes must be whole numbers from 1 to 256.',
      );
    }
    expect(() => buildIco([{ size: 16, png: new Uint8Array([0xff, 0xd8, 0xff]) }])).toThrow(
      'An icon image could not be saved as PNG.',
    );
  });
});

describe('placement', () => {
  it('fits a wide picture whole, centred with bars above and below', () => {
    expect(placement({ width: 200, height: 100 }, 32, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 200,
      sh: 100,
      dx: 0,
      dy: 8,
      dw: 32,
      dh: 16,
    });
  });

  it('crops a tall picture to its centred square', () => {
    expect(placement({ width: 100, height: 300 }, 16, 'cover')).toEqual({
      sx: 0,
      sy: 100,
      sw: 100,
      sh: 100,
      dx: 0,
      dy: 0,
      dw: 16,
      dh: 16,
    });
  });

  it('fills the square either way for a square picture, upscaling a tiny one', () => {
    const contain = placement({ width: 8, height: 8 }, 256, 'contain');
    expect(contain).toMatchObject({ dx: 0, dy: 0, dw: 256, dh: 256 });
    expect(placement({ width: 8, height: 8 }, 256, 'cover')).toEqual(contain);
  });
});

describe('halvingSteps', () => {
  it('halves until within a factor of two of the target', () => {
    expect(halvingSteps({ width: 1024, height: 1024 }, { width: 16, height: 16 })).toEqual([
      { width: 512, height: 512 },
      { width: 256, height: 256 },
      { width: 128, height: 128 },
      { width: 64, height: 64 },
      { width: 32, height: 32 },
    ]);
  });

  it('takes no step when shrinking by two or less, or enlarging', () => {
    expect(halvingSteps({ width: 32, height: 32 }, { width: 16, height: 16 })).toEqual([]);
    expect(halvingSteps({ width: 8, height: 8 }, { width: 256, height: 256 })).toEqual([]);
  });

  it('stops by the shorter ratio for odd shapes and never reaches zero', () => {
    const steps = halvingSteps({ width: 3001, height: 7 }, { width: 32, height: 2 });
    expect(steps).toEqual([{ width: 1501, height: 4 }]);
  });
});

describe('outputName', () => {
  it('swaps the extension for .ico', () => {
    expect(outputName('Logo final.svg')).toBe('Logo final.ico');
    expect(outputName('ロゴ.png')).toBe('ロゴ.ico');
    expect(outputName('')).toBe('favicon.ico');
  });
});
