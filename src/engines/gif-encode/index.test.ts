import { describe, expect, it, vi } from 'vitest';
import { composeGif, readGif as decodeGif } from '@/engines/gif-decode';
import {
  checkGif,
  ditherToPalette,
  encodeGif,
  encodeIndexedAnimation,
  MAX_GIF_FRAMES,
  nearestFinder,
  repeatField,
  sharedSample,
  type GifFrame,
  type GifOptions,
  type Palette,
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

describe('algorithmic upgrades', () => {
  it('matches full-frame serpentine Floyd-Steinberg bit-for-bit with the rolling 2-row buffer', () => {
    const width = 41;
    const height = 27;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = (y * width + x) * 4;
        rgba[p] = Math.round((x / (width - 1)) * 255);
        rgba[p + 1] = Math.round((y / (height - 1)) * 255);
        rgba[p + 2] = ((x * 13 + y * 29) * 7) & 255;
        rgba[p + 3] = 255;
      }
    }
    const palette: Palette = [
      [0, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [0, 255, 255],
      [255, 0, 255],
    ];
    const actual = ditherToPalette(rgba, width, height, palette, 'floyd-steinberg');

    // Independent reference full-frame serpentine Floyd-Steinberg using the same nearestFinder.
    const find = nearestFinder(palette);
    const work = new Float32Array(width * height * 3);
    for (let p = 0; p < width * height; p += 1) {
      work[p * 3] = rgba[p * 4] ?? 0;
      work[p * 3 + 1] = rgba[p * 4 + 1] ?? 0;
      work[p * 3 + 2] = rgba[p * 4 + 2] ?? 0;
    }
    const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
    const expected = new Uint8Array(width * height);
    const spread = (x: number, y: number, er: number, eg: number, eb: number, share: number) => {
      if (x < 0 || x >= width || y >= height) return;
      const q = (y * width + x) * 3;
      work[q] = (work[q] ?? 0) + er * share;
      work[q + 1] = (work[q + 1] ?? 0) + eg * share;
      work[q + 2] = (work[q + 2] ?? 0) + eb * share;
    };
    for (let y = 0; y < height; y += 1) {
      const forward = y % 2 === 0;
      const step = forward ? 1 : -1;
      for (let i = 0; i < width; i += 1) {
        const x = forward ? i : width - 1 - i;
        const p = y * width + x;
        const r = clamp(work[p * 3] ?? 0);
        const g = clamp(work[p * 3 + 1] ?? 0);
        const b = clamp(work[p * 3 + 2] ?? 0);
        const index = find(r, g, b);
        expected[p] = index;
        const chosen = palette[index] ?? [0, 0, 0];
        const er = r - (chosen[0] ?? 0);
        const eg = g - (chosen[1] ?? 0);
        const eb = b - (chosen[2] ?? 0);
        spread(x + step, y, er, eg, eb, 7 / 16);
        spread(x - step, y + 1, er, eg, eb, 3 / 16);
        spread(x, y + 1, er, eg, eb, 5 / 16);
        spread(x + step, y + 1, er, eg, eb, 1 / 16);
      }
    }
    expect(actual).toEqual(expected);
  });

  it('reuses a caller-supplied nearestFinder in ditherToPalette without rebuilding', () => {
    const palette: Palette = [
      [0, 0, 0],
      [255, 255, 255],
    ];
    const baseFind = nearestFinder(palette);
    const spy = vi.fn((r: number, g: number, b: number) => baseFind(r, g, b));
    const frameA = solid(4, 2, [250, 250, 250]);
    const frameB = solid(4, 2, [10, 10, 10]);
    const a = ditherToPalette(frameA, 4, 2, palette, 'none', spy);
    const b = ditherToPalette(frameB, 4, 2, palette, 'none', spy);
    expect([...a]).toEqual(Array(8).fill(1));
    expect([...b]).toEqual(Array(8).fill(0));
    expect(spy).toHaveBeenCalledTimes(16);
  });

  it('uses perceptual redmean distance rather than unweighted Euclidean distance', () => {
    // Target (100, 100, 100):
    // - Entry 0 (100, 120, 100): dG=20 -> Euclidean^2 = 400, redmean = 4 * 400 = 1600
    // - Entry 1 (100, 100, 124): dB=24 -> Euclidean^2 = 576, redmean = ((667 * 576) >> 8) = 1500
    // Perceptual redmean penalizes green error more heavily, so entry 1 wins.
    const find = nearestFinder([
      [100, 120, 100],
      [100, 100, 124],
    ]);
    expect(find(100, 100, 100)).toBe(1);

    // At high red (rmean = 220), red weight (512 + 220 = 732) exceeds blue weight (767 - 220 = 547):
    // - Entry 0 (200, 100, 100): dR=20 -> ((722 * 400) >> 8) = 1128
    // - Entry 1 (220, 100, 122): dB=22 -> ((547 * 484) >> 8) = 1034
    const warmFind = nearestFinder([
      [200, 100, 100],
      [220, 100, 122],
    ]);
    expect(warmFind(220, 100, 100)).toBe(1);
  });

  it('crops opaque animations to dirty rects with transparent unchanged pixels and decodes accurately', async () => {
    const width = 128;
    const height = 128;
    // Static patterned background with a small 16×16 moving red square over 8 frames.
    const bgColors: [number, number, number][] = [
      [30, 60, 120],
      [40, 80, 140],
      [60, 110, 160],
      [20, 45, 90],
    ];
    const makeScene = (boxX: number, boxY: number): Uint8Array => {
      const rgba = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const p = (y * width + x) * 4;
          const inBox = x >= boxX && x < boxX + 16 && y >= boxY && y < boxY + 16;
          const color = inBox
            ? ([240, 40, 40] as const)
            : (bgColors[((x >> 3) + (y >> 3)) & 3] ?? [30, 60, 120]);
          rgba[p] = color[0];
          rgba[p + 1] = color[1];
          rgba[p + 2] = color[2];
          rgba[p + 3] = 255;
        }
      }
      return rgba;
    };
    const frames: GifFrame[] = Array.from({ length: 8 }, (_, f) => ({
      rgba: makeScene(16 + f * 8, 48),
      delayMs: 60,
    }));

    for (const palette of ['shared', 'per-frame'] as const) {
      const bytes = await encodeGif(frames, {
        width,
        height,
        colors: 16,
        dither: 'none',
        palette,
        plays: 0,
      });
      const decoded = decodeGif(bytes);
      expect(decoded.frames).toHaveLength(frames.length);
      // Frames 1..7 should be tightly cropped to the union of previous and current 16×16 box (24×16).
      for (let f = 1; f < decoded.frames.length; f += 1) {
        const frame = decoded.frames[f];
        expect(frame?.width).toBe(24);
        expect(frame?.height).toBe(16);
        expect(frame?.left).toBe(16 + (f - 1) * 8);
        expect(frame?.top).toBe(48);
        expect(frame?.transparentIndex).not.toBeNull();
        expect(frame?.disposal).toBe(1);
      }
      // Every composed frame must match the original source scene pixel-for-pixel.
      const composed = [...composeGif(decoded)];
      expect(composed).toHaveLength(frames.length);
      composed.forEach((shown, f) => {
        expect(new Uint8Array(shown.rgba)).toEqual(frames[f]?.rgba);
      });

      // Compare size against encoding the same 8 frames individually (no inter-frame delta).
      let uncroppedBytes = 0;
      for (const f of frames) {
        const single = await encodeGif([f], {
          width,
          height,
          colors: 16,
          dither: 'none',
          palette,
          plays: 0,
        });
        uncroppedBytes += single.length;
      }
      expect(bytes.length).toBeLessThan(uncroppedBytes * 0.5);
    }
  });

  it('emits a minimal 1×1 transparent sub-frame for identical consecutive frames while keeping timing', async () => {
    const width = 32;
    const height = 32;
    const frame0 = solid(width, height, [20, 120, 220]);
    const frame1 = frame0.slice();
    const frame2 = frame0.slice();
    frame2.set([255, 200, 0, 255], (10 * width + 15) * 4);

    for (const palette of ['shared', 'per-frame'] as const) {
      const bytes = await encodeGif(
        [
          { rgba: frame0, delayMs: 100 },
          { rgba: frame1, delayMs: 150 },
          { rgba: frame2, delayMs: 200 },
        ],
        { width, height, colors: 16, dither: 'none', palette, plays: 0 },
      );
      const decoded = decodeGif(bytes);
      expect(decoded.frames.map((f) => f.delayMs)).toEqual([100, 150, 200]);
      // Frame 1 is identical to frame 0: minimal 1×1 transparent no-op.
      expect(decoded.frames[1]).toMatchObject({
        width: 1,
        height: 1,
        left: 0,
        top: 0,
        disposal: 1,
      });
      expect(decoded.frames[1]?.transparentIndex).not.toBeNull();
      // Frame 2 only changed pixel (15, 10): minimal 1×1 update at (15, 10).
      expect(decoded.frames[2]).toMatchObject({ width: 1, height: 1, left: 15, top: 10 });
      const composed = [...composeGif(decoded)];
      expect(new Uint8Array(composed[0]?.rgba ?? [])).toEqual(frame0);
      expect(new Uint8Array(composed[1]?.rgba ?? [])).toEqual(frame1);
      expect(new Uint8Array(composed[2]?.rgba ?? [])).toEqual(frame2);
    }
  });

  it('preserves transparent frames and restoreToBackground disposal in indexed animations', async () => {
    const palette: Palette = [
      [0, 0, 0],
      [255, 0, 0],
    ];
    // Moving 1×1 opaque red pixel on a 3×1 transparent canvas: default disposal=2 must clear trails.
    const bytes = await encodeIndexedAnimation(
      [
        {
          width: 3,
          height: 1,
          indices: Uint8Array.of(1, 0, 0),
          palette,
          transparentIndex: 0,
          delayMs: 80,
        },
        {
          width: 3,
          height: 1,
          indices: Uint8Array.of(0, 1, 0),
          palette,
          transparentIndex: 0,
          delayMs: 80,
        },
        {
          width: 3,
          height: 1,
          indices: Uint8Array.of(0, 0, 1),
          palette,
          transparentIndex: 0,
          delayMs: 80,
        },
      ],
      { plays: 0 },
    );
    const decoded = decodeGif(bytes);
    expect(decoded.frames.map((f) => f.disposal)).toEqual([2, 2, 2]);
    const composed = [...composeGif(decoded)];
    expect([...(composed[0]?.rgba ?? [])]).toEqual([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect([...(composed[1]?.rgba ?? [])]).toEqual([0, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
    expect([...(composed[2]?.rgba ?? [])]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 255]);
  });
});
