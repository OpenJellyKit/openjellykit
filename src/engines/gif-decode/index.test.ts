import { describe, expect, it } from 'vitest';
import { encodeGif } from '@/engines/gif-encode';
import { ToolError } from '@/lib/errors';
import {
  composeGif,
  frameIndices,
  frameRgba,
  partialBlocks,
  readGif,
  shownDelayMs,
  shownDurationMs,
  type GifFile,
} from './index';
import { interlacedRows, lzwDecode } from './lzw';

/* A GIF writer for tests, independent of the code under test: literal codes only, with a clear
 * code before the table would widen the codes, so every byte is predictable. */

function lzwEncode(indices: number[], minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const size = minCodeSize + 1;
  const chunk = Math.max(1, clear - 2);
  const codes: number[] = [];
  for (let i = 0; i < indices.length; i += chunk) {
    codes.push(clear, ...indices.slice(i, i + chunk));
  }
  codes.push(clear + 1);
  const out: number[] = [];
  let datum = 0;
  let bits = 0;
  for (const code of codes) {
    datum |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(datum & 0xff);
      datum >>>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(datum & 0xff);
  return out;
}

function subBlocks(data: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 255) {
    const part = data.slice(i, i + 255);
    out.push(part.length, ...part);
  }
  out.push(0);
  return out;
}

const u16 = (value: number) => [value & 0xff, (value >> 8) & 0xff];

type TestFrame = {
  left?: number;
  top?: number;
  width: number;
  height: number;
  indices: number[];
  delayCs?: number;
  disposal?: number;
  transparent?: number;
  interlaced?: boolean;
  palette?: number[][];
  minCodeSize?: number;
};

function table(palette: number[][]): { bits: number; bytes: number[] } {
  let bits = 0;
  while (1 << (bits + 1) < palette.length) bits += 1;
  const bytes: number[] = [];
  for (let i = 0; i < 1 << (bits + 1); i += 1) bytes.push(...(palette[i] ?? [0, 0, 0]));
  return { bits, bytes };
}

function makeGif(options: {
  width: number;
  height: number;
  palette?: number[][];
  loop?: number;
  frames: TestFrame[];
  version?: '87a' | '89a';
  noTrailer?: boolean;
}): Uint8Array {
  const out: number[] = [...'GIF'].map((c) => c.charCodeAt(0));
  out.push(...[...(options.version ?? '89a')].map((c) => c.charCodeAt(0)));
  out.push(...u16(options.width), ...u16(options.height));
  if (options.palette) {
    const { bits, bytes } = table(options.palette);
    out.push(0x80 | 0x70 | bits, 0, 0, ...bytes);
  } else {
    out.push(0, 0, 0);
  }
  if (options.loop !== undefined) {
    out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)));
    out.push(3, 1, ...u16(options.loop), 0);
  }
  for (const frame of options.frames) {
    const flags = ((frame.disposal ?? 0) << 2) | (frame.transparent !== undefined ? 1 : 0);
    out.push(0x21, 0xf9, 4, flags, ...u16(frame.delayCs ?? 10), frame.transparent ?? 0, 0);
    out.push(0x2c, ...u16(frame.left ?? 0), ...u16(frame.top ?? 0));
    out.push(...u16(frame.width), ...u16(frame.height));
    let indices = frame.indices;
    if (frame.interlaced) {
      const rows = interlacedRows(frame.height);
      indices = [];
      for (const row of rows) {
        indices.push(...frame.indices.slice(row * frame.width, (row + 1) * frame.width));
      }
    }
    const local = frame.palette ? table(frame.palette) : null;
    out.push((local ? 0x80 | local.bits : 0) | (frame.interlaced ? 0x40 : 0));
    if (local) out.push(...local.bytes);
    const min = frame.minCodeSize ?? 2;
    out.push(min, ...subBlocks(lzwEncode(indices, min)));
  }
  if (!options.noTrailer) out.push(0x3b);
  return new Uint8Array(out);
}

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const WHITE = [255, 255, 255];
const PALETTE = [RED, GREEN, BLUE, WHITE];

/** The RGBA of a composed frame as a grid of single letters: R G B W, or . for transparent. */
function picture(rgba: Uint8ClampedArray, width: number): string[] {
  const names = new Map([
    ['255,0,0,255', 'R'],
    ['0,255,0,255', 'G'],
    ['0,0,255,255', 'B'],
    ['255,255,255,255', 'W'],
    ['0,0,0,0', '.'],
  ]);
  const rows: string[] = [];
  for (let y = 0; y < rgba.length / 4 / width; y += 1) {
    let row = '';
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 4;
      row += names.get([...rgba.subarray(p, p + 4)].join(',')) ?? '?';
    }
    rows.push(row);
  }
  return rows;
}

function composed(gif: GifFile): string[][] {
  return [...composeGif(gif)].map((frame) => picture(frame.rgba, gif.width));
}

describe('lzwDecode', () => {
  it('decodes the classic 10 × 10 sample from the GIF specification walkthrough', () => {
    // The widely published example: a red/blue/white 10 × 10 image, minimum code size 2.
    const data = new Uint8Array([
      0x8c, 0x2d, 0x99, 0x87, 0x2a, 0x1c, 0xdc, 0x33, 0xa0, 0x02, 0x75, 0xec, 0x95, 0xfa, 0xa8,
      0xde, 0x60, 0x8c, 0x04, 0x91, 0x4c, 0x01,
    ]);
    const { indices, written } = lzwDecode(data, 2, 100);
    expect(written).toBe(100);
    const rows = Array.from({ length: 10 }, (_, y) =>
      [...indices.subarray(y * 10, y * 10 + 10)].join(''),
    );
    expect(rows).toEqual([
      '1111122222',
      '1111122222',
      '1111122222',
      '1110000222',
      '1110000222',
      '2220000111',
      '2220000111',
      '2222211111',
      '2222211111',
      '2222211111',
    ]);
  });

  it('round-trips literal-only data at every minimum code size', () => {
    for (let min = 1; min <= 8; min += 1) {
      const colors = 1 << min;
      const indices = Array.from({ length: 777 }, (_, i) => (i * 7 + (i >> 3)) % colors);
      const { indices: out, written } = lzwDecode(
        new Uint8Array(lzwEncode(indices, min)),
        min,
        777,
      );
      expect(written).toBe(777);
      expect([...out]).toEqual(indices);
    }
  });

  it('stops at the first impossible code instead of looping or overrunning', () => {
    // Clear (4), then code 7, which the table cannot have yet.
    const bits = [4, 7, 7, 7];
    let datum = 0;
    bits.forEach((code, i) => (datum |= code << (i * 3)));
    const { written } = lzwDecode(new Uint8Array([datum & 0xff, (datum >> 8) & 0xff]), 2, 50);
    expect(written).toBe(0);
  });

  it('never writes past the pixel count, however much data follows', () => {
    const data = new Uint8Array(lzwEncode(new Array(5000).fill(1), 2));
    const { indices, written } = lzwDecode(data, 2, 10);
    expect(written).toBe(10);
    expect(indices.length).toBe(10);
  });

  it('reports how far it got when the data runs out', () => {
    const full = lzwEncode([0, 1, 2, 3, 0, 1, 2, 3], 2);
    const { written } = lzwDecode(new Uint8Array(full.slice(0, 2)), 2, 8);
    expect(written).toBeGreaterThan(0);
    expect(written).toBeLessThan(8);
  });
});

describe('interlacedRows', () => {
  it('lists rows in the four passes of the format', () => {
    expect([...interlacedRows(10)]).toEqual([0, 8, 4, 2, 6, 1, 3, 5, 7, 9]);
    expect([...interlacedRows(1)]).toEqual([0]);
    expect([...interlacedRows(3)]).toEqual([0, 2, 1]);
  });
});

describe('readGif', () => {
  it('reads the size, palette, loop count, delays and disposal of each frame', () => {
    const gif = readGif(
      makeGif({
        width: 3,
        height: 2,
        palette: PALETTE,
        loop: 0,
        frames: [
          { width: 3, height: 2, indices: [0, 1, 2, 3, 0, 1], delayCs: 25, disposal: 1 },
          {
            width: 1,
            height: 1,
            left: 2,
            top: 1,
            indices: [3],
            delayCs: 0,
            disposal: 2,
            transparent: 0,
          },
        ],
      }),
    );
    expect(gif.version).toBe('89a');
    expect([gif.width, gif.height]).toEqual([3, 2]);
    expect(gif.loopCount).toBe(0);
    expect(gif.plays).toBe(0);
    expect(gif.frames).toHaveLength(2);
    expect(gif.frames[0]).toMatchObject({ delayMs: 250, disposal: 1, transparentIndex: null });
    expect(gif.frames[1]).toMatchObject({
      left: 2,
      top: 1,
      delayMs: 0,
      disposal: 2,
      transparentIndex: 0,
    });
    expect(gif.durationMs).toBe(250);
    expect(shownDurationMs(gif)).toBe(350);
    expect(gif.truncated).toBe(false);
  });

  it('counts plays as browsers do: no loop block plays once, n repeats play n + 1 times', () => {
    const frames = [{ width: 1, height: 1, indices: [0] }];
    expect(readGif(makeGif({ width: 1, height: 1, palette: PALETTE, frames })).plays).toBe(1);
    expect(readGif(makeGif({ width: 1, height: 1, palette: PALETTE, frames, loop: 2 })).plays).toBe(
      3,
    );
  });

  it('reads GIF87a files, which have no extensions', () => {
    const bytes = makeGif({ width: 2, height: 1, palette: PALETTE, frames: [], version: '87a' });
    // A GIF87a image descriptor with no control extension in front of it.
    const body = [0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0, 2, ...subBlocks(lzwEncode([2, 3], 2)), 0x3b];
    const file = new Uint8Array([...bytes.subarray(0, bytes.length - 1), ...body]);
    const gif = readGif(file);
    expect(gif.version).toBe('87a');
    expect(composed(gif)).toEqual([['BW']]);
  });

  it('refuses a file that is not a GIF, in words', () => {
    expect(() => readGif(new TextEncoder().encode('PNG not a gif at all'))).toThrow(
      'This file is not a GIF image.',
    );
    expect(() => readGif(new Uint8Array(0))).toThrow(ToolError);
  });

  it('refuses a header cut short, and a file with no frames', () => {
    expect(() => readGif(new TextEncoder().encode('GIF89a\x01'))).toThrow(
      'This GIF is damaged or incomplete, so it cannot be read.',
    );
    expect(() => readGif(makeGif({ width: 1, height: 1, palette: PALETTE, frames: [] }))).toThrow(
      'This GIF has no pictures in it.',
    );
  });

  it('keeps the frames before a cut, and the part of a frame that arrived', () => {
    const frames = Array.from({ length: 3 }, () => ({
      width: 4,
      height: 4,
      indices: new Array(16).fill(1),
    }));
    const whole = makeGif({ width: 4, height: 4, palette: PALETTE, frames });
    const gif = readGif(whole.subarray(0, whole.length - 6));
    expect(gif.truncated).toBe(true);
    expect(gif.frames).toHaveLength(3);
    const last = composed(gif)[2];
    expect(last?.[0]).toBe('GGGG');
  });

  it('stops at a byte no GIF block starts with', () => {
    const bytes = makeGif({
      width: 1,
      height: 1,
      palette: PALETTE,
      frames: [{ width: 1, height: 1, indices: [0] }],
    });
    const corrupt = new Uint8Array([...bytes.subarray(0, bytes.length - 1), 0x99, 0x2c, 0x3b]);
    const gif = readGif(corrupt);
    expect(gif.frames).toHaveLength(1);
    expect(gif.truncated).toBe(true);
  });

  it('refuses absurd dimensions from the header before allocating anything', () => {
    const bytes = makeGif({
      width: 65535,
      height: 65535,
      palette: PALETTE,
      frames: [{ width: 1, height: 1, indices: [0] }],
    });
    expect(() => readGif(bytes)).toThrow(/65,535 × 65,535 pixels/);
    const frameHuge = makeGif({ width: 1, height: 1, palette: PALETTE, frames: [] });
    const descriptor = [0x2c, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0, 2, 2, 0x4c, 0x01, 0, 0x3b];
    expect(() =>
      readGif(new Uint8Array([...frameHuge.subarray(0, frameHuge.length - 1), ...descriptor])),
    ).toThrow(ToolError);
  });

  it('caps an absurd frame count and says so', () => {
    const frames = Array.from({ length: 12 }, () => ({ width: 1, height: 1, indices: [0] }));
    const gif = readGif(makeGif({ width: 1, height: 1, palette: PALETTE, frames }), {
      maxFrames: 5,
    });
    expect(gif.frames).toHaveLength(5);
    expect(gif.capped).toBe(true);
  });

  it('grows the picture to a first frame larger than the logical screen, as browsers do', () => {
    const gif = readGif(
      makeGif({
        width: 0,
        height: 0,
        palette: PALETTE,
        frames: [{ width: 2, height: 2, indices: [0, 1, 2, 3] }],
      }),
    );
    expect([gif.width, gif.height]).toEqual([2, 2]);
    expect(composed(gif)).toEqual([['RG', 'BW']]);
  });

  it('skips comment and unknown application extensions', () => {
    const bytes = makeGif({
      width: 1,
      height: 1,
      palette: PALETTE,
      frames: [{ width: 1, height: 1, indices: [2] }],
    });
    const comment = [0x21, 0xfe, 5, ...[...'hello'].map((c) => c.charCodeAt(0)), 0];
    const app = [0x21, 0xff, 11, ...[...'XMP DataXMP'].map((c) => c.charCodeAt(0)), 2, 9, 9, 0];
    const head = bytes.subarray(0, 13 + 12);
    const file = new Uint8Array([...head, ...comment, ...app, ...bytes.subarray(head.length)]);
    expect(composed(readGif(file))).toEqual([['B']]);
  });
});

describe('frameIndices and frameRgba', () => {
  it('un-interlaces rows', () => {
    const indices = Array.from({ length: 10 * 2 }, (_, i) => Math.floor(i / 2) % 4);
    const gif = readGif(
      makeGif({
        width: 2,
        height: 10,
        palette: PALETTE,
        frames: [{ width: 2, height: 10, indices, interlaced: true }],
      }),
    );
    const frame = gif.frames[0];
    if (!frame) throw new Error('no frame');
    expect(frame.interlaced).toBe(true);
    expect([...frameIndices(frame).indices]).toEqual(indices);
  });

  it('uses a local palette over the global one', () => {
    const gif = readGif(
      makeGif({
        width: 2,
        height: 1,
        palette: PALETTE,
        frames: [{ width: 2, height: 1, indices: [0, 1], palette: [WHITE, BLUE] }],
      }),
    );
    expect(gif.frames[0]?.localPalette).toBe(true);
    expect(composed(gif)).toEqual([['WB']]);
  });

  it('leaves see-through, out-of-palette and missing pixels transparent', () => {
    const gif = readGif(
      makeGif({
        width: 4,
        height: 1,
        palette: [RED, GREEN],
        frames: [{ width: 4, height: 1, indices: [0, 1, 3, 1], transparent: 1, minCodeSize: 2 }],
      }),
    );
    const frame = gif.frames[0];
    if (!frame) throw new Error('no frame');
    expect(picture(frameRgba(frame), 4)).toEqual(['R...']);
  });

  it('refuses a minimum code size the format does not allow', () => {
    const bytes = makeGif({
      width: 1,
      height: 1,
      palette: PALETTE,
      frames: [{ width: 1, height: 1, indices: [0] }],
    });
    const at = bytes.indexOf(0x2c) + 10;
    const bad = bytes.slice();
    bad[at] = 12;
    const frame = readGif(bad).frames[0];
    if (!frame) throw new Error('no frame');
    expect(() => frameIndices(frame)).toThrow(
      'Frame 1 of this GIF is damaged and cannot be decoded.',
    );
  });
});

describe('composeGif', () => {
  const base = { width: 3, height: 1, indices: [0, 0, 0] }; // RRR

  it('disposal 0 and 1 leave the frame for the next one to draw over', () => {
    for (const disposal of [0, 1]) {
      const gif = readGif(
        makeGif({
          width: 3,
          height: 1,
          palette: PALETTE,
          frames: [
            { ...base, disposal },
            { width: 1, height: 1, left: 1, indices: [2] },
          ],
        }),
      );
      expect(composed(gif)).toEqual([['RRR'], ['RBR']]);
    }
  });

  it('disposal 2 clears the frame area to transparent', () => {
    const gif = readGif(
      makeGif({
        width: 3,
        height: 1,
        palette: PALETTE,
        frames: [
          { ...base, disposal: 1 },
          { width: 1, height: 1, left: 1, indices: [2], disposal: 2 },
          { width: 1, height: 1, left: 2, indices: [3] },
        ],
      }),
    );
    expect(composed(gif)).toEqual([['RRR'], ['RBR'], ['R.W']]);
  });

  it('disposal 3 puts back what was under the frame', () => {
    const gif = readGif(
      makeGif({
        width: 3,
        height: 1,
        palette: PALETTE,
        frames: [
          { ...base, disposal: 1 },
          { width: 2, height: 1, left: 0, indices: [1, 2], disposal: 3 },
          { width: 1, height: 1, left: 2, indices: [3] },
        ],
      }),
    );
    expect(composed(gif)).toEqual([['RRR'], ['GBR'], ['RRW']]);
  });

  it('transparent pixels show the frame underneath', () => {
    const gif = readGif(
      makeGif({
        width: 3,
        height: 1,
        palette: PALETTE,
        frames: [base, { width: 3, height: 1, indices: [3, 1, 3], transparent: 3 }],
      }),
    );
    expect(composed(gif)).toEqual([['RRR'], ['RGR']]);
  });

  it('cuts off the parts of a frame outside the picture', () => {
    const gif = readGif(
      makeGif({
        width: 2,
        height: 2,
        palette: PALETTE,
        frames: [
          { width: 2, height: 2, indices: [0, 0, 0, 0] },
          { width: 2, height: 2, left: 1, top: 1, indices: [2, 2, 2, 2], disposal: 3 },
          { width: 1, height: 1, left: 9, top: 9, indices: [1] },
        ],
      }),
    );
    expect(composed(gif)).toEqual([
      ['RR', 'RR'],
      ['RR', 'RB'],
      ['RR', 'RR'],
    ]);
  });

  it('yields only the frames asked for, built on all the ones before', () => {
    const gif = readGif(
      makeGif({
        width: 3,
        height: 1,
        palette: PALETTE,
        frames: [
          base,
          { width: 1, height: 1, left: 0, indices: [1] },
          { width: 1, height: 1, left: 1, indices: [2] },
          { width: 1, height: 1, left: 2, indices: [3] },
        ],
      }),
    );
    const out = [...composeGif(gif, { from: 1, to: 2 })];
    expect(out.map((frame) => frame.index)).toEqual([1, 2]);
    expect(out.map((frame) => picture(frame.rgba, 3))).toEqual([['GRR'], ['GBR']]);
  });

  it('yields fresh copies, so earlier frames are not changed by later ones', () => {
    const gif = readGif(
      makeGif({
        width: 1,
        height: 1,
        palette: PALETTE,
        frames: [
          { width: 1, height: 1, indices: [0] },
          { width: 1, height: 1, indices: [1] },
        ],
      }),
    );
    const [first, second] = [...composeGif(gif)];
    expect(picture(first?.rgba ?? new Uint8ClampedArray(), 1)).toEqual(['R']);
    expect(picture(second?.rgba ?? new Uint8ClampedArray(), 1)).toEqual(['G']);
  });
});

describe('round trip with gif-encode', () => {
  it('reads back exactly the pixels, delays and play count that were written', async () => {
    const width = 17;
    const height = 9;
    const colors = [RED, GREEN, BLUE, WHITE, [10, 20, 30], [200, 100, 50]];
    const frames = Array.from({ length: 4 }, (_, f) => {
      const rgba = new Uint8Array(width * height * 4);
      for (let p = 0; p < width * height; p += 1) {
        const color = colors[(p + f * 3) % colors.length] ?? RED;
        rgba.set([...color, 255], p * 4);
      }
      return { rgba, delayMs: 40 + f * 30 };
    });
    for (const palette of ['per-frame', 'shared'] as const) {
      const bytes = await encodeGif(frames, {
        width,
        height,
        colors: 16,
        dither: 'none',
        palette,
        plays: 3,
      });
      const gif = readGif(bytes);
      expect([gif.width, gif.height, gif.plays]).toEqual([width, height, 3]);
      expect(gif.frames.map((frame) => frame.delayMs)).toEqual([40, 70, 100, 130]);
      const out = [...composeGif(gif)];
      expect(out).toHaveLength(4);
      out.forEach((frame, f) => {
        expect([...frame.rgba]).toEqual([...(frames[f]?.rgba ?? [])]);
      });
    }
  });

  it('decodes a large photo-like frame whose codes reach 12 bits', async () => {
    const width = 300;
    const height = 200;
    const rgba = new Uint8Array(width * height * 4);
    let seed = 7;
    for (let p = 0; p < width * height; p += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      rgba.set([seed & 0xe0, (seed >> 8) & 0xe0, (seed >> 16) & 0xc0, 255], p * 4);
    }
    const bytes = await encodeGif([{ rgba, delayMs: 100 }], {
      width,
      height,
      colors: 256,
      dither: 'none',
      palette: 'per-frame',
      plays: 1,
    });
    const gif = readGif(bytes);
    expect(gif.plays).toBe(1);
    const [frame] = [...composeGif(gif)];
    expect([...(frame?.rgba ?? [])]).toEqual([...rgba]);
  });
});

describe('shownDelayMs', () => {
  it('shows delays under 20 ms for 100 ms, as browsers do', () => {
    expect(shownDelayMs(0)).toBe(100);
    expect(shownDelayMs(10)).toBe(100);
    expect(shownDelayMs(20)).toBe(20);
    expect(shownDelayMs(1500)).toBe(1500);
  });
});

describe('hostile and boundary input', () => {
  it('decodes a code the decoder has not built yet (the KwKwK case)', () => {
    // Codes 4 (clear), 0, 6 (= the next code, "0" + "0"), 5 (end), three bits each.
    expect([...lzwDecode(new Uint8Array([0x84, 0x0b]), 2, 3).indices]).toEqual([0, 0, 0]);
  });

  it('ignores a frame placed wholly outside the picture, whatever its disposal', () => {
    const gif = readGif(
      makeGif({
        width: 2,
        height: 1,
        palette: PALETTE,
        frames: [
          { width: 2, height: 1, indices: [0, 1] },
          { left: 60_000, top: 60_000, width: 2, height: 1, indices: [2, 2], disposal: 3 },
          { left: 1, width: 4, height: 1, indices: [3, 3, 3, 3], disposal: 2 },
          { width: 1, height: 1, indices: [2] },
        ],
      }),
    );
    expect(composed(gif)).toEqual([['RG'], ['RG'], ['RW'], ['B.']]);
  });

  it('treats the reserved disposal values 4 to 7 as unspecified', () => {
    const gif = readGif(
      makeGif({
        width: 1,
        height: 1,
        palette: PALETTE,
        frames: [
          { width: 1, height: 1, indices: [0], disposal: 7 },
          { width: 1, height: 1, indices: [1], transparent: 1 },
        ],
      }),
    );
    expect(gif.frames[0]?.disposal).toBe(0);
    expect(composed(gif)).toEqual([['R'], ['R']]);
  });

  it('refuses a frame whose minimum code size is impossible, in words, while composing', () => {
    const gif = readGif(
      makeGif({
        width: 1,
        height: 1,
        palette: PALETTE,
        frames: [{ width: 1, height: 1, indices: [0] }],
      }),
    );
    const frame = gif.frames[0];
    if (!frame) throw new Error('no frame');
    frame.minCodeSize = 0;
    expect(() => [...composeGif(gif)]).toThrow(ToolError);
    frame.minCodeSize = 12;
    expect(() => [...composeGif(gif)]).toThrow(/Frame 1 of this GIF is damaged/);
  });

  it('refuses a global palette cut short as damaged', () => {
    const header = [...'GIF89a'].map((c) => c.charCodeAt(0));
    const bytes = new Uint8Array([...header, 1, 0, 1, 0, 0xf7, 0, 0, 1, 2, 3]);
    expect(() => readGif(bytes)).toThrow(
      'This GIF is damaged or incomplete, so it cannot be read.',
    );
  });

  it('stops partialBlocks at the zero sub-block terminator without reading trailing extensions', () => {
    // Two LZW bytes, a 0x00 block terminator, then a Graphic Control Extension and trailer.
    const bytes = new Uint8Array([
      0xaa, // preceding header byte (skipped via start = 1)
      2,
      0x10,
      0x20,
      0, // GIF sub-block terminator
      0x21,
      0xf9,
      4,
      0,
      10,
      0,
      0,
      0,
      0x3b,
    ]);
    expect([...partialBlocks(bytes, 1)]).toEqual([0x10, 0x20]);

    // Still collects a final sub-block cut short before EOF when there is no terminator.
    const truncated = new Uint8Array([2, 0x10, 0x20, 5, 0x30, 0x40]);
    expect([...partialBlocks(truncated, 0)]).toEqual([0x10, 0x20, 0x30, 0x40]);
  });

  it('ends random bytes after a valid header in frames or a ToolError, never a hang', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff;
      return seed & 0xff;
    };
    const header = [...'GIF89a'].map((c) => c.charCodeAt(0));
    for (let run = 0; run < 300; run += 1) {
      // A small screen and an image block early, so many runs reach the frame code.
      const body = [4, 0, 4, 0, 0, 0, 0, 0x2c, ...Array.from({ length: 300 }, random)];
      try {
        const gif = readGif(new Uint8Array([...header, ...body]), { maxPixels: 1_000_000 });
        for (const frame of composeGif(gif)) {
          expect(frame.rgba.length).toBe(gif.width * gif.height * 4);
        }
      } catch (error) {
        expect(error).toBeInstanceOf(ToolError);
      }
    }
  });
});
