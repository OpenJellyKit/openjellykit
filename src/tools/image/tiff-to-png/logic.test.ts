import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  decodePage,
  decodePages,
  failureNote,
  flattenOnWhite,
  lzwDecode,
  MAX_PAGES,
  outputSize,
  packBitsDecode,
  pageName,
  pageProblem,
  pageRgba,
  planPages,
  readTiff,
  summarize,
  toRgba,
  type Tiff,
} from './logic';
import { s } from './strings';
import { buildTiff, firstIfdOffset, lzwLiterals, type FixturePage } from './tiff-fixture';

const BIG = 50_000_000;

async function rgbaOf(tiff: Uint8Array, page = 0, opaque = false): Promise<number[]> {
  const parsed = readTiff(tiff);
  const p = parsed.pages[page];
  if (!p) throw new Error('no such page');
  expect(pageProblem(p, BIG)).toBeNull();
  return [...(await pageRgba(tiff, parsed, p, opaque))];
}

function rgbPage(extra: Partial<FixturePage> = {}): FixturePage {
  return {
    width: 2,
    height: 2,
    bitsPerSample: [8, 8, 8],
    photometric: 2,
    strips: [new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])],
    ...extra,
  };
}
const RGB_ANSWER = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255];

/** A TIFF LZW encoder (early change, clear when the table is full), written for the round trip. */
function lzwEncode(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let acc = 0;
  let accBits = 0;
  let width = 9;
  const write = (code: number) => {
    acc = (acc << width) | code;
    accBits += width;
    while (accBits >= 8) {
      out.push((acc >> (accBits - 8)) & 0xff);
      accBits -= 8;
    }
    acc &= (1 << accBits) - 1;
  };
  const table = new Map<number, number>();
  let next = 258;
  write(256);
  let prefix = -1;
  for (const byte of data) {
    if (prefix < 0) {
      prefix = byte;
      continue;
    }
    const key = prefix * 256 + byte;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    write(prefix);
    table.set(key, next);
    next += 1;
    if (next === 1 << width && width < 12) width += 1;
    if (next === 4094) {
      write(256);
      table.clear();
      next = 258;
      width = 9;
    }
    prefix = byte;
  }
  if (prefix >= 0) {
    write(prefix);
    next += 1;
    if (next === 1 << width && width < 12) width += 1;
  }
  write(257);
  if (accBits > 0) out.push((acc << (8 - accBits)) & 0xff);
  return new Uint8Array(out);
}

/**
 * A baseline JPEG, written here, of flat 8 × 8 blocks side by side: three components, no
 * subsampling, quantisation 1, DC coefficients only. Components are labelled R, G and B and no
 * marker says how to read them, as libtiff writes the strips of an RGB page.
 */
function rgbJpeg(blocks: [number, number, number][]): Uint8Array {
  let bits = '';
  const previous = [0, 0, 0];
  for (const block of blocks) {
    for (let c = 0; c < 3; c += 1) {
      const dc = 8 * ((block[c] ?? 0) - 128);
      const diff = dc - (previous[c] ?? 0);
      previous[c] = dc;
      const category = diff === 0 ? 0 : Math.floor(Math.log2(Math.abs(diff))) + 1;
      bits += { 0: '00', 10: '01', 11: '10' }[category] ?? '';
      if (category > 0) {
        const extra = diff > 0 ? diff : diff + 2 ** category - 1;
        bits += extra.toString(2).padStart(category, '0');
      }
      bits += '0'; // End of block: no AC coefficients.
    }
  }
  const scan: number[] = [];
  for (const byte of bitsToBytes(bits.padEnd(Math.ceil(bits.length / 8) * 8, '1'))) {
    scan.push(byte);
    if (byte === 0xff) scan.push(0);
  }
  const width = blocks.length * 8;
  return new Uint8Array([
    ...[0xff, 0xd8],
    ...[0xff, 0xdb, 0, 67, 0, ...new Array<number>(64).fill(1)],
    ...[0xff, 0xc0, 0, 17, 8, 0, 8, width >> 8, width & 0xff, 3],
    ...[0x52, 0x11, 0, 0x47, 0x11, 0, 0x42, 0x11, 0],
    ...[0xff, 0xc4, 0, 22, 0x00, 0, 3, ...new Array<number>(14).fill(0), 0, 10, 11],
    ...[0xff, 0xc4, 0, 20, 0x10, 1, ...new Array<number>(15).fill(0), 0],
    ...[0xff, 0xda, 0, 12, 3, 0x52, 0, 0x47, 0, 0x42, 0, 0, 63, 0],
    ...scan,
    ...[0xff, 0xd9],
  ]);
}

function bitsToBytes(bits: string): Uint8Array {
  const padded = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const out = new Uint8Array(padded.length / 8);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(padded.slice(i * 8, i * 8 + 8), 2);
  return out;
}

describe('readTiff', () => {
  it('reads both byte orders and every page of a multi-page file', () => {
    for (const le of [true, false]) {
      const tiff = buildTiff(
        [
          rgbPage(),
          {
            width: 3,
            height: 1,
            bitsPerSample: [8],
            photometric: 1,
            strips: [new Uint8Array(3)],
          },
        ],
        le,
      );
      const parsed = readTiff(tiff);
      expect(parsed.littleEndian).toBe(le);
      expect(parsed.pages.map((p) => [p.number, p.width, p.height, p.samples])).toEqual([
        [1, 2, 2, 3],
        [2, 3, 1, 1],
      ]);
      expect(parsed.cut).toBe(false);
    }
  });

  it('refuses what is not a TIFF, and names BigTIFF', () => {
    expect(() => readTiff(new Uint8Array())).toThrow(s.notTiff);
    expect(() => readTiff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toThrow(s.notTiff);
    expect(() => readTiff(new Uint8Array([0x49, 0x49, 41, 0, 8, 0, 0, 0]))).toThrow(s.notTiff);
    expect(() => readTiff(new Uint8Array([0x49, 0x49, 43, 0, 8, 0, 0, 0, 0, 0, 0, 0]))).toThrow(
      s.bigTiff,
    );
  });

  it('refuses a first page that lies outside the file', () => {
    expect(() => readTiff(new Uint8Array([0x49, 0x49, 42, 0, 0xff, 0xff, 0, 0]))).toThrow(
      s.damaged,
    );
    const tiff = buildTiff([rgbPage()]);
    expect(() => readTiff(tiff.subarray(0, tiff.length - 10))).toThrow(s.damaged);
  });

  it('stops at a page list that loops back on itself, and says so', () => {
    const tiff = buildTiff([rgbPage(), rgbPage()]);
    const view = new DataView(tiff.buffer);
    const first = firstIfdOffset(tiff);
    const second = view.getUint32(first + 2 + view.getUint16(first, true) * 12, true);
    const entries = view.getUint16(second, true);
    view.setUint32(second + 2 + entries * 12, first, true);
    const parsed = readTiff(tiff);
    expect(parsed.pages).toHaveLength(2);
    expect(parsed.cut).toBe(true);
    expect(summarize(parsed, BIG)).toContain('damaged after page 2');
  });

  it('leaves out reduced-resolution previews and masks, which are not pages', () => {
    const tiff = buildTiff([
      rgbPage(),
      rgbPage({ subfileType: 1 }),
      rgbPage({ subfileType: 4 }),
      { ...rgbPage(), photometric: 4, bitsPerSample: [1], strips: [new Uint8Array(2)] },
    ]);
    const parsed = readTiff(tiff);
    expect(parsed.pages).toHaveLength(1);
    expect(parsed.previews).toBe(3);
    expect(summarize(parsed, BIG)).toBe('2 × 2 px. 3 preview images inside the file are left out.');
    expect(() => readTiff(buildTiff([rgbPage({ subfileType: 1 })]))).toThrow(s.noPages);
  });

  it(`stops at ${MAX_PAGES} pages`, () => {
    const page: FixturePage = {
      width: 1,
      height: 1,
      bitsPerSample: [8],
      photometric: 1,
      strips: [new Uint8Array(1)],
    };
    expect(readTiff(buildTiff(Array.from({ length: MAX_PAGES }, () => page))).pages).toHaveLength(
      MAX_PAGES,
    );
    expect(() => readTiff(buildTiff(Array.from({ length: MAX_PAGES + 1 }, () => page)))).toThrow(
      s.tooManyPages(MAX_PAGES),
    );
  });

  it('names hostile sizes and counts in words, before any pixel is decoded', () => {
    const problem = (page: Partial<FixturePage>) =>
      pageProblem(readTiff(buildTiff([rgbPage(page)])).pages[0]!, BIG);
    // A strip byte count of 4 GB, zero width or height, rows per strip of 0 or 2^32 - 1.
    expect(problem({ extra: [[279, 4, [0xffffffff]]] })).toBe(s.reasonDamaged);
    expect(problem({ width: 0 })).toBe(s.reasonDamaged);
    expect(problem({ height: 0 })).toBe(s.reasonDamaged);
    expect(problem({ rowsPerStrip: 0 })).toBeNull();
    expect(problem({ rowsPerStrip: 0xffffffff })).toBeNull();
    // 100,000 × 100,000 pixels: refused for its size, whatever its strips say.
    expect(problem({ width: 100_000, height: 100_000 })).toBe(
      s.reasonTooLarge(100_000, 100_000, BIG / 1_000_000),
    );
    expect(
      problem({
        width: 100_000,
        height: 100_000,
        rowsPerStrip: 100_000,
        extra: [[279, 4, [12]]],
      }),
    ).toBe(s.reasonTooLarge(100_000, 100_000, BIG / 1_000_000));
    // Tiles of 1 × 1 for a huge page: far more tiles than the file lists.
    expect(
      problem({
        width: 60_000,
        height: 60_000,
        tile: { width: 1, height: 1 },
        strips: [new Uint8Array(4)],
      }),
    ).toBe(s.reasonDamaged);
    // An entry whose count runs past the end of the file is unreadable, not trusted.
    const tiff = buildTiff([rgbPage()]);
    const view = new DataView(tiff.buffer);
    const ifd = firstIfdOffset(tiff);
    for (let i = 0; i < view.getUint16(ifd, true); i += 1) {
      const at = ifd + 2 + i * 12;
      if (view.getUint16(at, true) === 273) view.setUint32(at + 4, 0x40000000, true);
    }
    expect(pageProblem(readTiff(tiff).pages[0]!, BIG)).toBe(s.reasonDamaged);
  });

  it('marks a page whose data lies outside the file as damaged, without reading it', () => {
    const page = rgbPage({ extra: [[273, 4, [999_999]]] });
    const parsed = readTiff(buildTiff([page]));
    expect(parsed.pages[0]?.damaged).toBe(true);
    expect(() => planPages(parsed, BIG)).toThrow(s.nothingConvertible(s.reasonDamaged));
  });

  it('works out byte counts that an old uncompressed file left out', async () => {
    const tiff = buildTiff([rgbPage({ extra: [[279, 4, []]] })]);
    // An empty StripByteCounts entry reads as missing.
    expect(await rgbaOf(tiff)).toEqual(RGB_ANSWER);
  });
});

describe('decoding: colour models and depths', () => {
  it('reads 8-bit RGB in either byte order', async () => {
    expect(await rgbaOf(buildTiff([rgbPage()]))).toEqual(RGB_ANSWER);
    expect(await rgbaOf(buildTiff([rgbPage()], false))).toEqual(RGB_ANSWER);
  });

  it('reads 16-bit RGB, keeping the top eight bits rounded, in either byte order', async () => {
    const values = [0xffff, 0x0000, 0x8080, 0x7f7f, 0x0101, 0xfefe];
    for (const le of [true, false]) {
      const bytes = new Uint8Array(12);
      const view = new DataView(bytes.buffer);
      values.forEach((v, i) => view.setUint16(i * 2, v, le));
      const tiff = buildTiff(
        [{ width: 2, height: 1, bitsPerSample: [16, 16, 16], photometric: 2, strips: [bytes] }],
        le,
      );
      expect(await rgbaOf(tiff)).toEqual([255, 0, 128, 255, 127, 1, 254, 255]);
    }
  });

  it('reads grey at 1, 2, 4, 8 and 16 bits, and WhiteIsZero', async () => {
    const grey = (bits: number, data: number[], photometric = 1) =>
      buildTiff([
        { width: 4, height: 1, bitsPerSample: [bits], photometric, strips: [new Uint8Array(data)] },
      ]);
    const greys = (rgba: number[]) => rgba.filter((_, i) => i % 4 === 0);
    expect(greys(await rgbaOf(grey(1, [0b1010_0000])))).toEqual([255, 0, 255, 0]);
    expect(greys(await rgbaOf(grey(1, [0b1010_0000], 0)))).toEqual([0, 255, 0, 255]);
    expect(greys(await rgbaOf(grey(2, [0b00_01_10_11])))).toEqual([0, 85, 170, 255]);
    expect(greys(await rgbaOf(grey(4, [0x0f, 0x8a])))).toEqual([0, 255, 136, 170]);
    expect(greys(await rgbaOf(grey(8, [0, 1, 128, 255], 0)))).toEqual([255, 254, 127, 0]);
    expect(greys(await rgbaOf(grey(16, [0, 0, 0xff, 0xff, 0x00, 0x80, 0x7f, 0x7f])))).toEqual([
      0, 255, 128, 127,
    ]);
  });

  it('reads grey with alpha', async () => {
    const tiff = buildTiff([
      {
        width: 2,
        height: 1,
        bitsPerSample: [8, 8],
        photometric: 1,
        extraSamples: [2],
        strips: [new Uint8Array([10, 255, 20, 0])],
      },
    ]);
    expect(await rgbaOf(tiff)).toEqual([10, 10, 10, 255, 20, 20, 20, 0]);
  });

  it('reads RGBA, undoing associated (premultiplied) alpha', async () => {
    const page = (kind: number): FixturePage => ({
      width: 1,
      height: 1,
      bitsPerSample: [8, 8, 8, 8],
      photometric: 2,
      extraSamples: [kind],
      strips: [new Uint8Array([100, 50, 0, 128])],
    });
    expect(await rgbaOf(buildTiff([page(2)]))).toEqual([100, 50, 0, 128]);
    expect(await rgbaOf(buildTiff([page(1)]))).toEqual([199, 100, 0, 128]);
    // An extra sample of unspecified meaning is not transparency.
    expect(await rgbaOf(buildTiff([page(0)]))).toEqual([100, 50, 0, 255]);
  });

  it('reads palette images at 1, 4 and 8 bits', async () => {
    const map = (bits: number) => {
      const n = 2 ** bits;
      const out = new Array<number>(3 * n).fill(0);
      out[1] = 65535; // index 1: red
      if (n > 2) {
        out[n + 2] = 65535; // index 2: green
        out[2 * n + 3] = 65535; // index 3: blue
      }
      return out;
    };
    const page = (bits: number, data: number[], width: number): FixturePage => ({
      width,
      height: 1,
      bitsPerSample: [bits],
      photometric: 3,
      colorMap: map(bits),
      strips: [new Uint8Array(data)],
    });
    expect(await rgbaOf(buildTiff([page(8, [0, 1, 2, 3], 4)]))).toEqual([
      0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
    ]);
    expect(await rgbaOf(buildTiff([page(4, [0x01, 0x23], 4)]))).toEqual([
      0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
    ]);
    expect(await rgbaOf(buildTiff([page(1, [0b0100_0000], 2)]))).toEqual([
      0, 0, 0, 255, 255, 0, 0, 255,
    ]);
  });

  it('converts CMYK at 8 and 16 bits with the plain formula, and CMYK with alpha', async () => {
    const cmyk8 = buildTiff([
      {
        width: 4,
        height: 1,
        bitsPerSample: [8, 8, 8, 8],
        photometric: 5,
        strips: [new Uint8Array([255, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 128, 255, 0])],
      },
    ]);
    expect(await rgbaOf(cmyk8)).toEqual([
      0, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 127, 0, 255,
    ]);
    const cmyk16 = buildTiff([
      {
        width: 1,
        height: 1,
        bitsPerSample: [16, 16, 16, 16],
        photometric: 5,
        strips: [new Uint8Array([0xff, 0xff, 0, 0, 0, 0, 0, 0])],
      },
    ]);
    expect(await rgbaOf(cmyk16)).toEqual([0, 255, 255, 255]);
    const withAlpha = buildTiff([
      {
        width: 1,
        height: 1,
        bitsPerSample: [8, 8, 8, 8, 8],
        photometric: 5,
        extraSamples: [2],
        strips: [new Uint8Array([0, 0, 0, 0, 64])],
      },
    ]);
    expect(await rgbaOf(withAlpha)).toEqual([255, 255, 255, 64]);
  });
});

describe('decoding: layouts and compression', () => {
  const grid = (width: number, height: number) =>
    Uint8Array.from({ length: width * height }, (_, i) => i & 255);

  it('reads several strips, the last one short', async () => {
    const tiff = buildTiff([
      {
        width: 3,
        height: 5,
        bitsPerSample: [8],
        photometric: 1,
        rowsPerStrip: 2,
        strips: [grid(3, 5).subarray(0, 6), grid(3, 5).subarray(6, 12), grid(3, 5).subarray(12)],
      },
    ]);
    const greys = (await rgbaOf(tiff)).filter((_, i) => i % 4 === 0);
    expect(greys).toEqual([...grid(3, 5)]);
  });

  /** A 20 × 18 grey image in 16 × 16 tiles: the right and bottom tiles hang over the edge. */
  function tiles(encode: (tile: Uint8Array) => Uint8Array, predictor = false): FixturePage {
    const width = 20;
    const height = 18;
    const out: Uint8Array[] = [];
    for (let ty = 0; ty < 2; ty += 1) {
      for (let tx = 0; tx < 2; tx += 1) {
        const tile = new Uint8Array(256);
        for (let y = 0; y < 16; y += 1) {
          for (let x = 0; x < 16; x += 1) {
            const gx = tx * 16 + x;
            const gy = ty * 16 + y;
            tile[y * 16 + x] = gx < width && gy < height ? (gy * width + gx) & 255 : 77;
          }
        }
        if (predictor) {
          for (let y = 0; y < 16; y += 1) {
            for (let x = 15; x > 0; x -= 1) {
              tile[y * 16 + x] = ((tile[y * 16 + x] ?? 0) - (tile[y * 16 + x - 1] ?? 0)) & 255;
            }
          }
        }
        out.push(encode(tile));
      }
    }
    return {
      width,
      height,
      bitsPerSample: [8],
      photometric: 1,
      tile: { width: 16, height: 16 },
      strips: out,
      compression: encode === identity ? 1 : 5,
      predictor: predictor ? 2 : undefined,
    };
  }
  const identity = (tile: Uint8Array) => tile;

  it('reads tiles, clipping those that hang over the edge', async () => {
    const greys = (await rgbaOf(buildTiff([tiles(identity)]))).filter((_, i) => i % 4 === 0);
    expect(greys).toEqual([...grid(20, 18)]);
  });

  it('reads LZW tiles with the horizontal predictor, undone per tile row', async () => {
    const greys = (await rgbaOf(buildTiff([tiles(lzwEncode, true)]))).filter((_, i) => i % 4 === 0);
    expect(greys).toEqual([...grid(20, 18)]);
  });

  it('reads one uncompressed tile larger than the image', async () => {
    const tile = new Uint8Array(256).map((_, i) => i);
    const tiff = buildTiff([
      {
        width: 3,
        height: 3,
        bitsPerSample: [8],
        photometric: 1,
        tile: { width: 16, height: 16 },
        strips: [tile],
      },
    ]);
    expect((await rgbaOf(tiff)).filter((_, i) => i % 4 === 0)).toEqual([
      0, 1, 2, 16, 17, 18, 32, 33, 34,
    ]);
  });

  it('reads LZW, Deflate (under both its codes) and PackBits', async () => {
    const raw = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]);
    for (const page of [
      rgbPage({ compression: 5, strips: [lzwLiterals(raw)] }),
      rgbPage({ compression: 5, strips: [lzwEncode(raw)] }),
      rgbPage({ compression: 8, strips: [zlibSync(raw)] }),
      rgbPage({ compression: 32946, strips: [zlibSync(raw)] }),
      rgbPage({ compression: 32773, strips: [new Uint8Array([11, ...raw])] }),
      rgbPage({
        compression: 32773,
        strips: [new Uint8Array([0, 255, 0xfe, 0, 0, 255, 0xfe, 0, 0x80, 0xfd, 255])],
      }),
    ]) {
      expect(await rgbaOf(buildTiff([page]))).toEqual(RGB_ANSWER);
    }
  });

  it('undoes the predictor for 8-bit RGB and 16-bit big-endian grey', async () => {
    const rgb = buildTiff([
      rgbPage({
        compression: 8,
        predictor: 2,
        // Row 1: red, then green as a change from red; row 2: blue, then white from blue.
        strips: [zlibSync(new Uint8Array([255, 0, 0, 1, 255, 0, 0, 0, 255, 255, 255, 0]))],
      }),
    ]);
    expect(await rgbaOf(rgb)).toEqual(RGB_ANSWER);
    const grey16 = buildTiff(
      [
        {
          width: 3,
          height: 1,
          bitsPerSample: [16],
          photometric: 1,
          compression: 8,
          predictor: 2,
          strips: [zlibSync(new Uint8Array([0x10, 0x00, 0xf0, 0x00, 0x01, 0x00]))],
        },
      ],
      false,
    );
    // 0x1000, +0xf000 = 0x0000 (wraps), +0x0100 = 0x0100.
    expect((await rgbaOf(grey16)).filter((_, i) => i % 4 === 0)).toEqual([16, 0, 1]);
  });

  it('reads bits stored in reverse order (FillOrder 2)', async () => {
    const tiff = buildTiff([
      {
        width: 8,
        height: 1,
        bitsPerSample: [1],
        photometric: 1,
        strips: [new Uint8Array([0b0000_0011])],
        extra: [[266, 3, [2]]],
      },
    ]);
    expect((await rgbaOf(tiff)).filter((_, i) => i % 4 === 0)).toEqual([
      255, 255, 0, 0, 0, 0, 0, 0,
    ]);
  });

  it('reads CCITT Group 3 and Group 4 fax pages', async () => {
    const eol = '000000000001';
    const g3 = bitsToBytes(`${eol}10011${eol}00110101000101${eol}${eol}`);
    const g4 = bitsToBytes(`1001${'1011'}011${'000000000001'.repeat(2)}`);
    // Two-dimensional Group 3: each line's EOL is followed by a bit saying how it is coded.
    const g3TwoD = bitsToBytes(`${eol}1${'10011'}${eol}0${'001'}1011011${eol}1${eol}1`);
    const split = [255, 255, 255, 255, 0, 0, 0, 0];
    for (const [compression, data, t4, second] of [
      [3, g3, 0, [0, 0, 0, 0, 0, 0, 0, 0]],
      [3, g3TwoD, 1, split],
      [4, g4, 0, split],
    ] as const) {
      const tiff = buildTiff([
        {
          width: 8,
          height: 2,
          bitsPerSample: [1],
          photometric: 0,
          compression,
          strips: [data],
          extra: [[292, 4, [t4]]],
        },
      ]);
      const greys = (await rgbaOf(tiff)).filter((_, i) => i % 4 === 0);
      expect(greys.slice(0, 8)).toEqual([255, 255, 255, 255, 255, 255, 255, 255]);
      expect(greys.slice(8)).toEqual(second);
    }
  });

  it('reads a JPEG page whose data is RGB, not YCbCr, without converting its colours', async () => {
    // libtiff writes such pages with no marker naming the colour model; only the tag says RGB.
    const jpeg = rgbJpeg([
      [255, 0, 0],
      [0, 0, 255],
    ]);
    const page = (photometric: number): FixturePage => ({
      width: 16,
      height: 8,
      bitsPerSample: [8, 8, 8],
      photometric,
      compression: 7,
      strips: [jpeg],
    });
    const rgba = await rgbaOf(buildTiff([page(2)]));
    expect(rgba.slice(0, 4)).toEqual([255, 0, 0, 255]);
    expect(rgba.slice(15 * 4, 16 * 4)).toEqual([0, 0, 255, 255]);
    // The same data marked YCbCr is converted as YCbCr.
    expect((await rgbaOf(buildTiff([page(6)]))).slice(0, 4)).not.toEqual([255, 0, 0, 255]);
  });

  it('refuses a JPEG page whose data claims far more pixels than the page has', async () => {
    const jpeg = rgbJpeg([[255, 0, 0]]);
    // The frame header claims 15,000 × 15,000 pixels for an 8 × 8 page.
    const sof = jpeg.findIndex((b, i) => b === 0xff && jpeg[i + 1] === 0xc0);
    jpeg.set([0x3a, 0x98, 0x3a, 0x98], sof + 5);
    const tiff = buildTiff([
      {
        width: 8,
        height: 8,
        bitsPerSample: [8, 8, 8],
        photometric: 2,
        compression: 7,
        strips: [jpeg],
      },
    ]);
    const parsed = readTiff(tiff);
    await expect(decodePage(tiff, parsed.pages[0]!, true)).rejects.toThrow(s.pageFailed(1));
  });

  it('round-trips long LZW streams through table growth and resets', () => {
    let seed = 7;
    const random = Uint8Array.from({ length: 60_000 }, () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return (seed >>> 16) % 7;
    });
    expect(lzwDecode(lzwEncode(random), random.length)).toEqual(random);
    const noisy = Uint8Array.from({ length: 20_000 }, (_, i) => (i * 7919) % 251);
    expect(lzwDecode(lzwEncode(noisy), noisy.length)).toEqual(noisy);
  });

  it('PackBits stops where it should and refuses data that runs out', () => {
    expect([...packBitsDecode(new Uint8Array([0xfd, 9, 0x80, 1, 1, 2]), 5)]).toEqual([
      9, 9, 9, 9, 1,
    ]);
    expect(() => packBitsDecode(new Uint8Array([0xfd, 9]), 5)).toThrow();
  });
});

describe('hostile and damaged pages', () => {
  it('goes on to the next page when one fails while decoding, and says which failed', async () => {
    const bad = new Uint8Array([0x80, 0x7f, 0xff, 0xff, 0xff]);
    const tiff = buildTiff([
      rgbPage(),
      rgbPage({ compression: 5, strips: [bad] }),
      rgbPage({ compression: 5, strips: [lzwLiterals(new Uint8Array(12).fill(7))] }),
    ]);
    const results: (number | string)[] = [];
    await decodePages(tiff, [1, 2, 3], false, async (result) => {
      results.push('reason' in result ? result.reason : result.number);
    });
    expect(results).toEqual([1, s.pageFailed(2), 3]);
    expect(failureNote('scan.tif', [s.pageFailed(2)])).toEqual({
      name: 'scan-pages-not-converted.txt',
      text: s.failureNote('scan.tif', [s.pageFailed(2)]),
    });
    expect(s.failureNote('scan.tif', [s.pageFailed(2), s.pageFailed(5)])).toContain(
      'Page 2 could not be decoded',
    );
  });

  it('says a page is damaged when its LZW stream is cut short or nonsense', async () => {
    const raw = new Uint8Array(12).fill(9);
    for (const strip of [
      lzwLiterals(raw).subarray(0, 6),
      new Uint8Array([0x80, 0x7f, 0xff, 0xff, 0xff]),
    ]) {
      const tiff = buildTiff([rgbPage({ compression: 5, strips: [strip] })]);
      const parsed = readTiff(tiff);
      const page = parsed.pages[0];
      if (!page) throw new Error('no page');
      await expect(decodePage(tiff, page, true)).rejects.toThrow(s.pageFailed(1));
    }
  });

  it('says a page is damaged when its Deflate data is not Deflate, or too short', async () => {
    for (const strip of [new Uint8Array([1, 2, 3, 4, 5]), zlibSync(new Uint8Array(5))]) {
      const tiff = buildTiff([rgbPage({ compression: 8, strips: [strip] })]);
      const parsed = readTiff(tiff);
      await expect(decodePage(tiff, parsed.pages[0]!, true)).rejects.toThrow(s.pageFailed(1));
    }
  });

  it('never writes more than the page holds, whatever the data expands to', async () => {
    const tiff = buildTiff([rgbPage({ compression: 8, strips: [zlibSync(new Uint8Array(1e6))] })]);
    const parsed = readTiff(tiff);
    const data = await decodePage(tiff, parsed.pages[0]!, true);
    expect(data.length).toBe(12);
  });

  it('says a page is damaged when an uncompressed strip is shorter than the rows it must hold', async () => {
    const tiff = buildTiff([rgbPage({ strips: [new Uint8Array(5)] })]);
    const parsed = readTiff(tiff);
    await expect(decodePage(tiff, parsed.pages[0]!, true)).rejects.toThrow(s.pageFailed(1));
  });

  it('says a page is damaged when it has fewer strips than its rows need', () => {
    const tiff = buildTiff([rgbPage({ rowsPerStrip: 1 })]);
    expect(readTiff(tiff).pages[0]?.damaged).toBe(true);
  });

  it('refuses a palette image with no palette', () => {
    const tiff = buildTiff([
      { width: 1, height: 1, bitsPerSample: [8], photometric: 3, strips: [new Uint8Array(1)] },
    ]);
    expect(pageProblem(readTiff(tiff).pages[0]!, BIG)).toBe(s.reasonDamaged);
  });
});

describe('pageProblem: what cannot be converted, in words', () => {
  const problem = (page: Partial<FixturePage>, maxPixels = BIG) =>
    pageProblem(readTiff(buildTiff([rgbPage(page)])).pages[0]!, maxPixels);

  it('names compressions it cannot decode', () => {
    expect(problem({ compression: 34661 })).toBe(s.reasonCompression('JBIG'));
    expect(problem({ compression: 6 })).toBe(s.reasonCompression('old-style JPEG'));
    expect(problem({ compression: 34712 })).toBe(s.reasonCompression('JPEG 2000'));
    expect(problem({ compression: 50000 })).toBe(s.reasonCompression('Zstandard'));
    expect(problem({ compression: 9 })).toBe(s.reasonUnknownCompression(9));
  });

  it('refuses floating-point, signed, planar and mixed-depth samples', () => {
    expect(problem({ bitsPerSample: [32, 32, 32], sampleFormat: [3, 3, 3] })).toBe(s.reasonFloat);
    expect(problem({ sampleFormat: [2, 2, 2] })).toBe(s.reasonSigned);
    const planes = [new Uint8Array(4), new Uint8Array(4), new Uint8Array(4)];
    expect(problem({ planar: 2, strips: planes })).toBe(s.reasonPlanar);
    expect(problem({ bitsPerSample: [5, 6, 5] })).toBe(s.reasonDepth('5/6/5'));
    expect(problem({ bitsPerSample: [32, 32, 32] })).toBe(s.reasonDepth('32'));
    expect(problem({ bitsPerSample: [12], photometric: 1 })).toBe(s.reasonDepth('12'));
  });

  it('refuses colour models it cannot read', () => {
    expect(problem({ photometric: 8 })).toBe(s.reasonColor(s.colorLab));
    expect(problem({ photometric: 32844 })).toBe(s.reasonColor(s.colorLogLuv));
    expect(problem({ photometric: 6 })).toBe(s.reasonColor(s.colorYcbcr));
    expect(problem({ photometric: 77 })).toBe(s.reasonColor(s.colorUnknown(77)));
    expect(problem({ photometric: 5, bitsPerSample: [8, 8, 8, 8], extra: [[332, 3, [2]]] })).toBe(
      s.reasonColor(s.colorInks),
    );
    expect(problem({ photometric: 1 })).toBe(s.reasonChannels(3));
    expect(problem({ bitsPerSample: [8] })).toBe(s.reasonChannels(1));
  });

  it('refuses a floating-point predictor', () => {
    expect(problem({ compression: 5, predictor: 3 })).toBe(s.reasonPredictor);
  });

  it('refuses a page larger than the browser can take, before decoding it', () => {
    expect(problem({}, 3)).toBe(s.reasonTooLarge(2, 2, 0.000003));
    expect(s.reasonTooLarge(5000, 4000, 16.777216)).toContain('16.8 megapixels');
  });
});

describe('planPages and summarize', () => {
  const twoPages = (): Tiff =>
    readTiff(
      buildTiff([
        rgbPage(),
        rgbPage({ compression: 34661 }),
        rgbPage(),
        rgbPage({ photometric: 8 }),
      ]),
    );

  it('converts the pages it can and names the ones it cannot', () => {
    const plan = planPages(twoPages(), BIG);
    expect(plan.convertible.map((p) => p.number)).toEqual([1, 3]);
    expect(plan.skipped).toEqual([
      { page: 2, reason: s.reasonCompression('JBIG') },
      { page: 4, reason: s.reasonColor(s.colorLab) },
    ]);
    expect(summarize(twoPages(), BIG)).toBe(
      '4 pages. Page 2 cannot be converted: it uses JBIG compression, which this tool cannot decode. Page 4 cannot be converted: it uses the CIE L*a*b* colour model, which this tool cannot read.',
    );
  });

  it('caps the list of problem pages', () => {
    const tiff = readTiff(
      buildTiff([rgbPage(), ...Array.from({ length: 5 }, () => rgbPage({ planar: 2 }))]),
    );
    const text = summarize(tiff, BIG);
    expect(text).toContain('Page 4 cannot');
    expect(text).not.toContain('Page 5 cannot');
    expect(text).toContain('2 more pages cannot be converted either.');
  });

  it('says plainly when no page can be converted', () => {
    const tiff = readTiff(buildTiff([rgbPage({ compression: 34661 })]));
    expect(() => planPages(tiff, BIG)).toThrow(s.nothingConvertible(s.reasonCompression('JBIG')));
    expect(summarize(tiff, BIG)).toBe(
      '2 × 2 px. This TIFF cannot be converted: it uses JBIG compression, which this tool cannot decode.',
    );
  });
});

describe('output', () => {
  it('names pages with a padded number, and a single page plainly', () => {
    expect(pageName('scan.tif', 1, 1, 'png')).toBe('scan.png');
    expect(pageName('scan.final.TIFF', 3, 12, 'jpg')).toBe('scan.final-page-03.jpg');
    expect(pageName('fax.tif', 7, 9, 'png')).toBe('fax-page-7.png');
    expect(pageName('.tif', 1, 2, 'png')).toBe('.tif-page-1.png');
    expect(pageName('Ünïcode 書類.tiff', 2, 100, 'png')).toBe('Ünïcode 書類-page-002.png');
  });

  it('turns and mirrors each page as its Orientation tag says', async () => {
    const [a, b, c, d, e, f] = [10, 20, 30, 40, 50, 60];
    const expected: Record<number, [number, number, number[]]> = {
      1: [3, 2, [a, b, c, d, e, f]],
      2: [3, 2, [c, b, a, f, e, d]],
      3: [3, 2, [f, e, d, c, b, a]],
      4: [3, 2, [d, e, f, a, b, c]],
      5: [2, 3, [a, d, b, e, c, f]],
      6: [2, 3, [d, a, e, b, f, c]],
      7: [2, 3, [f, c, e, b, d, a]],
      8: [2, 3, [c, f, b, e, a, d]],
    };
    for (const [orientation, [width, height, greys]] of Object.entries(expected)) {
      const tiff = buildTiff([
        {
          width: 3,
          height: 2,
          bitsPerSample: [8],
          photometric: 1,
          strips: [new Uint8Array([a, b, c, d, e, f])],
          extra: [[274, 3, [Number(orientation)]]],
        },
      ]);
      const page = readTiff(tiff).pages[0]!;
      expect(outputSize(page)).toEqual({ width, height });
      expect((await rgbaOf(tiff)).filter((_, i) => i % 4 === 0)).toEqual(greys);
    }
  });

  it('flattens transparency onto white for JPEG', async () => {
    const rgba = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 128, 10, 20, 30, 255]);
    flattenOnWhite(rgba);
    expect([...rgba]).toEqual([255, 255, 255, 255, 127, 127, 127, 255, 10, 20, 30, 255]);
    const tiff = buildTiff([
      {
        width: 1,
        height: 1,
        bitsPerSample: [8, 8],
        photometric: 1,
        extraSamples: [2],
        strips: [new Uint8Array([0, 0])],
      },
    ]);
    expect(await rgbaOf(tiff, 0, true)).toEqual([255, 255, 255, 255]);
  });

  it('decodes a large page in one piece', async () => {
    const width = 1500;
    const height = 1000;
    const data = new Uint8Array(width * height * 3).map((_, i) => i % 251);
    const tiff = buildTiff([
      {
        width,
        height,
        bitsPerSample: [8, 8, 8],
        photometric: 2,
        rowsPerStrip: 16,
        strips: chunk(data, width * 3 * 16),
      },
    ]);
    const parsed = readTiff(tiff);
    const rgba = toRgba(parsed.pages[0]!, await decodePage(tiff, parsed.pages[0]!, true));
    expect(rgba.length).toBe(width * height * 4);
    expect([rgba[(width * height - 1) * 4], rgba[(width * height - 1) * 4 + 3]]).toEqual([
      data[width * height * 3 - 3],
      255,
    ]);
  });
});

function chunk(data: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += size) out.push(data.subarray(i, i + size));
  return out;
}
