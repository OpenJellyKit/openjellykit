import { describe, expect, it } from 'vitest';
import { isPng, MAX_ICO_IMAGES, readIcoDirectory, writeIco } from './index';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function fakePng(extra: number, fill = 7): Uint8Array {
  return Uint8Array.from([...SIGNATURE, ...new Array<number>(extra).fill(fill)]);
}

describe('writeIco', () => {
  it('writes the header and one entry byte for byte', () => {
    const png = fakePng(4);
    const ico = writeIco([{ width: 16, height: 16, png }]);
    expect([...ico.subarray(0, 22)]).toEqual([
      0,
      0,
      1,
      0,
      1,
      0, // reserved, type 1 (icon), one image
      16,
      16,
      0,
      0,
      1,
      0,
      32,
      0, // 16 × 16, no palette, 1 plane, 32 bits
      12,
      0,
      0,
      0, // 12 bytes of data
      22,
      0,
      0,
      0, // starting right after the directory
    ]);
    expect([...ico.subarray(22)]).toEqual([...png]);
    expect(ico.length).toBe(34);
  });

  it('sorts smallest first and lays the data out in order', () => {
    const big = fakePng(10, 1);
    const small = fakePng(2, 2);
    const ico = writeIco([
      { width: 48, height: 48, png: big },
      { width: 16, height: 16, png: small },
    ]);
    const entries = readIcoDirectory(ico);
    expect(entries.map((entry) => entry.width)).toEqual([16, 48]);
    expect(entries[0]).toMatchObject({ offset: 38, length: 10, png: true, bitCount: 32 });
    expect(entries[1]).toMatchObject({ offset: 48, length: 18 });
    expect([...ico.subarray(48, 66)]).toEqual([...big]);
  });

  it('stores 256 as 0 and reads it back as 256', () => {
    const ico = writeIco([{ width: 256, height: 256, png: fakePng(1) }]);
    expect(ico[6]).toBe(0);
    expect(ico[7]).toBe(0);
    expect(readIcoDirectory(ico)[0]).toMatchObject({ width: 256, height: 256 });
  });

  it('keeps non-square sizes apart', () => {
    const ico = writeIco([
      { width: 32, height: 16, png: fakePng(1) },
      { width: 16, height: 32, png: fakePng(1) },
    ]);
    expect(readIcoDirectory(ico)).toHaveLength(2);
  });

  it('refuses what an icon cannot hold', () => {
    expect(() => writeIco([])).toThrow('An icon file needs at least one image.');
    expect(() => writeIco([{ width: 0, height: 16, png: fakePng(1) }])).toThrow(
      'An icon image must be from 1 to 256 pixels a side; this one is 0 × 16.',
    );
    expect(() => writeIco([{ width: 257, height: 257, png: fakePng(1) }])).toThrow('257 × 257');
    expect(() => writeIco([{ width: 16.5, height: 16, png: fakePng(1) }])).toThrow('16.5 × 16');
    expect(() => writeIco([{ width: 16, height: 16, png: Uint8Array.from([1, 2, 3]) }])).toThrow(
      'Each image in an icon file must be a PNG.',
    );
    expect(() =>
      writeIco([
        { width: 16, height: 16, png: fakePng(1) },
        { width: 16, height: 16, png: fakePng(2) },
      ]),
    ).toThrow('The icon already has a 16 × 16 image.');
    const many = Array.from({ length: MAX_ICO_IMAGES + 1 }, (_, index) => ({
      width: index + 1,
      height: 1,
      png: fakePng(0),
    }));
    expect(() => writeIco(many)).toThrow(`at most ${MAX_ICO_IMAGES} images`);
  });
});

describe('readIcoDirectory', () => {
  it('refuses what is not an icon', () => {
    expect(() => readIcoDirectory(new Uint8Array())).toThrow('This is not an icon (.ico) file.');
    expect(() => readIcoDirectory(Uint8Array.from(SIGNATURE))).toThrow('not an icon');
    expect(() => readIcoDirectory(Uint8Array.from([0, 0, 1, 0, 0, 0]))).toThrow('not an icon');
    expect(() => readIcoDirectory(Uint8Array.from([0, 0, 2, 0, 1, 0]))).toThrow('not an icon');
  });

  it('refuses a directory or entry that runs past the end', () => {
    expect(() => readIcoDirectory(Uint8Array.from([0, 0, 1, 0, 3, 0]))).toThrow('damaged');
    const ico = writeIco([{ width: 16, height: 16, png: fakePng(4) }]);
    expect(() => readIcoDirectory(ico.subarray(0, ico.length - 1))).toThrow('damaged');
  });

  it('reads a bitmap-style entry as not PNG', () => {
    const ico = writeIco([{ width: 16, height: 16, png: fakePng(4) }]);
    ico[22] = 40; // a BITMAPINFOHEADER starts with its own size
    expect(readIcoDirectory(ico)[0]?.png).toBe(false);
  });

  it('reads from a view into a larger buffer', () => {
    const ico = writeIco([{ width: 32, height: 32, png: fakePng(3) }]);
    const padded = new Uint8Array(ico.length + 5);
    padded.set(ico, 5);
    expect(readIcoDirectory(padded.subarray(5))[0]).toMatchObject({ width: 32, offset: 22 });
  });
});

describe('isPng', () => {
  it('checks the signature only', () => {
    expect(isPng(fakePng(0))).toBe(true);
    expect(isPng(Uint8Array.from(SIGNATURE.slice(0, 7)))).toBe(false);
    expect(isPng(new Uint8Array(8))).toBe(false);
  });
});
