import { describe, expect, it } from 'vitest';
import {
  checkGif,
  ditherToPalette,
  encodeGif,
  MAX_GIF_FRAMES,
  nearestFinder,
  repeatField,
  sharedSample,
  type GifFrame,
  type GifOptions,
} from './index';

/** A minimal GIF reader written for these tests: block structure plus LZW decoding. */
function readGif(bytes: Uint8Array) {
  const text = (from: number, length: number) =>
    String.fromCharCode(...bytes.subarray(from, from + length));
  const u16 = (at: number) => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
  expect(text(0, 6)).toBe('GIF89a');
  const width = u16(6);
  const height = u16(8);
  const packed = bytes[10] ?? 0;
  let at = 13;
  const tableOf = (flags: number) => {
    const size = 1 << ((flags & 7) + 1);
    const table: number[][] = [];
    for (let i = 0; i < size; i += 1) table.push([...bytes.subarray(at + i * 3, at + i * 3 + 3)]);
    at += size * 3;
    return table;
  };
  const globalTable = packed & 0x80 ? tableOf(packed) : null;
  let loop: number | null = null;
  let delay = 0;
  const frames: { delayMs: number; palette: number[][]; indices: number[]; local: boolean }[] = [];
  const subBlocks = () => {
    const parts: number[] = [];
    while ((bytes[at] ?? 0) !== 0) {
      const size = bytes[at] ?? 0;
      parts.push(...bytes.subarray(at + 1, at + 1 + size));
      at += size + 1;
    }
    at += 1;
    return parts;
  };
  for (;;) {
    const block = bytes[at];
    if (block === 0x3b) break;
    if (block === 0x21) {
      const label = bytes[at + 1];
      at += 2;
      const data = subBlocks();
      if (label === 0xf9) delay = ((data[1] ?? 0) | ((data[2] ?? 0) << 8)) * 10;
      if (label === 0xff && String.fromCharCode(...data.slice(0, 11)) === 'NETSCAPE2.0') {
        loop = (data[12] ?? 0) | ((data[13] ?? 0) << 8);
      }
      continue;
    }
    expect(block).toBe(0x2c);
    const w = u16(at + 5);
    const h = u16(at + 7);
    const flags = bytes[at + 9] ?? 0;
    at += 10;
    const local = Boolean(flags & 0x80);
    const palette = local ? tableOf(flags) : (globalTable ?? []);
    const minCode = bytes[at] ?? 0;
    at += 1;
    frames.push({
      delayMs: delay,
      palette,
      indices: lzwDecode(subBlocks(), minCode, w * h),
      local,
    });
  }
  return { width, height, loop, frames };
}

function lzwDecode(data: number[], minCode: number, count: number): number[] {
  const clear = 1 << minCode;
  const end = clear + 1;
  let size = minCode + 1;
  let dict: number[][] = [];
  const reset = () => {
    dict = Array.from({ length: clear + 2 }, (_, i) => (i < clear ? [i] : []));
    size = minCode + 1;
  };
  reset();
  const out: number[] = [];
  let bit = 0;
  let previous: number[] | null = null;
  while (out.length < count) {
    let code = 0;
    for (let i = 0; i < size; i += 1, bit += 1) {
      code |= (((data[bit >> 3] ?? 0) >> (bit & 7)) & 1) << i;
    }
    if (code === clear) {
      reset();
      previous = null;
      continue;
    }
    if (code === end) break;
    let entry = dict[code];
    if (!entry && previous) entry = [...previous, previous[0] ?? 0];
    if (!entry) throw new Error('bad code');
    out.push(...entry);
    if (previous) dict.push([...previous, entry[0] ?? 0]);
    previous = entry;
    if (dict.length === 1 << size && size < 12) size += 1;
  }
  return out;
}

function solid(width: number, height: number, rgb: [number, number, number]): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) rgba.set([...rgb, 255], p * 4);
  return rgba;
}

const base: GifOptions = {
  width: 4,
  height: 2,
  colors: 256,
  dither: 'none',
  palette: 'per-frame',
  plays: 0,
};

describe('encodeGif', () => {
  it('encodes frames that decode back to the same colours and delays', async () => {
    const left = solid(4, 2, [255, 0, 0]);
    // Second frame: left half blue, right half white.
    const right = solid(4, 2, [0, 0, 255]);
    for (const p of [2, 3, 6, 7]) right.set([255, 255, 255, 255], p * 4);
    const bytes = await encodeGif(
      [
        { rgba: left, delayMs: 100 },
        { rgba: right, delayMs: 250 },
      ],
      base,
    );
    const gif = readGif(bytes);
    expect(gif).toMatchObject({ width: 4, height: 2, loop: 0 });
    expect(gif.frames.map((frame) => frame.delayMs)).toEqual([100, 250]);
    const colours = gif.frames.map((frame) =>
      frame.indices.map((index) => frame.palette[index]?.join(',')),
    );
    expect(colours[0]).toEqual(Array(8).fill('255,0,0'));
    expect(colours[1]).toEqual([
      '0,0,255',
      '0,0,255',
      '255,255,255',
      '255,255,255',
      '0,0,255',
      '0,0,255',
      '255,255,255',
      '255,255,255',
    ]);
    expect(gif.frames[1]?.local).toBe(true);
  });

  it('writes the play count', async () => {
    const frames = [{ rgba: solid(4, 2, [1, 2, 3]), delayMs: 100 }];
    expect(readGif(await encodeGif(frames, { ...base, plays: 0 })).loop).toBe(0);
    expect(readGif(await encodeGif(frames, { ...base, plays: 1 })).loop).toBeNull();
    expect(readGif(await encodeGif(frames, { ...base, plays: 3 })).loop).toBe(2);
  });

  it('shares one palette when asked', async () => {
    const frames = [
      { rgba: solid(4, 2, [255, 0, 0]), delayMs: 100 },
      { rgba: solid(4, 2, [0, 255, 0]), delayMs: 100 },
    ];
    const gif = readGif(await encodeGif(frames, { ...base, palette: 'shared' }));
    expect(gif.frames.map((frame) => frame.local)).toEqual([false, false]);
    expect(gif.frames[1]?.palette[gif.frames[1]?.indices[0] ?? 0]).toEqual([0, 255, 0]);
  });

  it('keeps a gradient within the colour limit, with each dither', async () => {
    const width = 64;
    const rgba = new Uint8Array(width * 4 * 4);
    for (let p = 0; p < width * 4; p += 1) {
      const v = Math.round(((p % width) / (width - 1)) * 255);
      rgba.set([v, 255 - v, 128, 255], p * 4);
    }
    for (const dither of ['none', 'ordered', 'floyd-steinberg'] as const) {
      const gif = readGif(
        await encodeGif([{ rgba, delayMs: 100 }], { ...base, width, height: 4, colors: 4, dither }),
      );
      const used = new Set(gif.frames[0]?.indices);
      expect(used.size).toBeLessThanOrEqual(4);
      expect(gif.frames[0]?.indices).toHaveLength(width * 4);
    }
  });

  it('reports progress and stops when aborted', async () => {
    const frames = Array.from({ length: 3 }, () => ({ rgba: solid(4, 2, [9, 9, 9]), delayMs: 50 }));
    const seen: number[] = [];
    await encodeGif(frames, base, { onProgress: (fraction) => seen.push(fraction) });
    expect(seen).toEqual([1 / 3, 2 / 3, 1]);
    const controller = new AbortController();
    const stopping = encodeGif(frames, base, {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    });
    await expect(stopping).rejects.toThrow();
  });

  it('does not change the caller’s pixels', async () => {
    const rgba = solid(4, 2, [10, 20, 30]);
    rgba[3] = 0;
    await encodeGif([{ rgba, delayMs: 100 }], base);
    expect([...rgba.subarray(0, 4)]).toEqual([10, 20, 30, 0]);
  });
});

describe('checkGif', () => {
  const frame = (delayMs = 100): GifFrame => ({ rgba: solid(4, 2, [0, 0, 0]), delayMs });
  it('refuses what it cannot encode, in words', () => {
    expect(() => checkGif([], base)).toThrow('An animated GIF needs at least one frame.');
    expect(() => checkGif([frame()], { ...base, width: 0 })).toThrow(
      'Width and height must be whole numbers of pixels from 1 to 4096.',
    );
    expect(() => checkGif([frame()], { ...base, height: 4097 })).toThrow('from 1 to 4096');
    expect(() => checkGif([frame()], { ...base, colors: 1 })).toThrow(
      'The number of colors must be a whole number from 2 to 256.',
    );
    expect(() => checkGif([frame()], { ...base, colors: 257 })).toThrow('2 to 256');
    expect(() => checkGif([frame(10)], base)).toThrow(
      'Each frame must show for 20 to 655350 milliseconds.',
    );
    expect(() => checkGif([frame(Number.NaN)], base)).toThrow('20 to 655350');
    expect(() => checkGif([frame()], { ...base, plays: -1 })).toThrow('Play count');
    expect(() => checkGif([frame(), { rgba: new Uint8Array(4), delayMs: 100 }], base)).toThrow(
      'Frame 2 does not match the width and height of the GIF.',
    );
    const many = Array.from({ length: MAX_GIF_FRAMES + 1 }, () => frame());
    expect(() => checkGif(many, base)).toThrow(`at most ${MAX_GIF_FRAMES} frames`);
  });
});

describe('pieces', () => {
  it('maps play counts to the repeat field', () => {
    expect([0, 1, 2, 10].map(repeatField)).toEqual([0, -1, 1, 9]);
  });

  it('finds the nearest colour', () => {
    const find = nearestFinder([
      [0, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
    ]);
    expect(find(10, 10, 10)).toBe(0);
    expect(find(240, 250, 245)).toBe(1);
    expect(find(200, 30, 20)).toBe(2);
  });

  it('dithers a mid grey into a mix of black and white', () => {
    const rgba = solid(8, 8, [128, 128, 128]);
    const palette = [
      [0, 0, 0],
      [255, 255, 255],
    ];
    const plain = ditherToPalette(rgba, 8, 8, palette, 'none');
    expect(new Set(plain).size).toBe(1);
    for (const mode of ['floyd-steinberg', 'ordered'] as const) {
      const mixed = ditherToPalette(rgba, 8, 8, palette, mode);
      const white = mixed.reduce((sum, index) => sum + index, 0);
      expect(white).toBeGreaterThan(24);
      expect(white).toBeLessThan(40);
    }
  });

  it('samples every frame for a shared palette', () => {
    const frames = [
      { rgba: solid(2, 1, [1, 1, 1]), delayMs: 100 },
      { rgba: solid(2, 1, [2, 2, 2]), delayMs: 100 },
    ];
    expect([...sharedSample(frames, 2)]).toEqual([
      1, 1, 1, 255, 1, 1, 1, 255, 2, 2, 2, 255, 2, 2, 2, 255,
    ]);
  });
});
