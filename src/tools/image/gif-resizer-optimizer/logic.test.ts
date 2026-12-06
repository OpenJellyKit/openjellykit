import { describe, expect, it } from 'vitest';
import { composeGif, readGif, shownDelayMs } from '@/engines/gif-decode';
import {
  encodeGif,
  encodeIndexedAnimation,
  type IndexedFrame,
  type Palette,
} from '@/engines/gif-encode';
import { isAbortError, ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  cropRect,
  describeOutcome,
  endingOf,
  groupFrames,
  MAX_WORK_PIXELS,
  notSmaller,
  outputName,
  outputSize,
  planWork,
  readSource,
  resampleFrame,
  shrinkGif,
  type Outcome,
  type SourceFacts,
} from './logic';
import meta from './meta';
import { fields, type Options } from './options';

const DEFAULTS = defaultValues(fields);
const options = (patch: Partial<Options> = {}): Options => ({ ...DEFAULTS, ...patch });

/* Test GIFs are written with the engine's exact writer (tested on its own against pictures
 * worked out by hand) and read back with the engine's decoder. */

const PALETTE: Palette = [
  [200, 30, 30],
  [30, 160, 60],
  [40, 70, 220],
  [250, 220, 40],
  [20, 20, 20],
  [240, 240, 240],
  [0, 0, 0],
];
const SEE = 6;

function rect(
  width: number,
  height: number,
  fill: (x: number, y: number) => number,
  patch: Partial<IndexedFrame> = {},
): IndexedFrame {
  const indices = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) indices[y * width + x] = fill(x, y);
  }
  return {
    width,
    height,
    indices,
    palette: PALETTE,
    transparentIndex: SEE,
    delayMs: 100,
    ...patch,
  };
}

/**
 * A 6 × 4 animation on a see-through background: a first frame with holes, then rectangles with
 * "restore to previous" (3), "restore to background" (2) and "keep" (1), a see-through pixel
 * drawn over a colour, and delays of 0, 30, 70, 100 and 250 ms. Plays three times.
 */
async function storyGif(): Promise<Uint8Array> {
  return encodeIndexedAnimation(
    [
      rect(6, 4, (x, y) => (y === 0 ? SEE : (x + y) % 3), { dispose: 1, delayMs: 100 }),
      rect(2, 2, () => 3, { left: 1, top: 1, dispose: 3, delayMs: 250 }),
      rect(3, 1, (x) => (x === 1 ? SEE : 4), { left: 3, top: 2, dispose: 2, delayMs: 30 }),
      rect(4, 2, (x, y) => (x === y ? SEE : 5), { left: 2, top: 0, dispose: 1, delayMs: 70 }),
      rect(1, 1, () => 2, { left: 0, top: 3, dispose: 1, delayMs: 20 }),
    ],
    { width: 6, height: 4, plays: 3 },
  ).then((bytes) => withDelay(bytes, 4, 0));
}

/** Rewrites one frame's stored delay (the writer refuses under 20 ms, but files have them). */
function withDelay(bytes: Uint8Array, frame: number, hundredths: number): Uint8Array {
  const out = bytes.slice();
  let seen = -1;
  for (let i = 0; i + 7 < out.length; i += 1) {
    if (out[i] === 0x21 && out[i + 1] === 0xf9 && out[i + 2] === 4 && out[i + 7] === 0) {
      seen += 1;
      if (seen === frame) {
        out[i + 4] = hundredths & 0xff;
        out[i + 5] = hundredths >> 8;
        return out;
      }
    }
  }
  throw new Error('frame not found');
}

type Shown = { pixels: number[][]; delayMs: number };

function play(bytes: Uint8Array) {
  const gif = readGif(bytes);
  const frames: Shown[] = [...composeGif(gif)].map((frame) => ({
    pixels: Array.from({ length: gif.width * gif.height }, (_, p) => [
      ...frame.rgba.subarray(p * 4, p * 4 + 4),
    ]),
    delayMs: frame.delayMs,
  }));
  return { gif, frames };
}

function cropPixels(
  pixels: number[][],
  stride: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const out: number[][] = [];
  for (let row = y; row < y + h; row += 1) {
    for (let col = x; col < x + w; col += 1) out.push(pixels[row * stride + col] ?? []);
  }
  return out;
}

const TRANSPARENT = [0, 0, 0, 0];

describe('shrinkGif keeps the animation', () => {
  it('shows the same pictures at the same times with every option at its default', async () => {
    const source = await storyGif();
    const before = play(source);
    const outcome = await shrinkGif(source, options());
    const after = play(outcome.bytes);
    expect(after.frames.map((f) => f.pixels)).toEqual(before.frames.map((f) => f.pixels));
    expect(after.frames.map((f) => f.delayMs)).toEqual(
      before.frames.map((f) => shownDelayMs(f.delayMs)),
    );
    expect(after.frames.map((f) => f.delayMs)).toEqual([100, 250, 30, 70, 100]);
    expect([after.gif.width, after.gif.height, after.gif.plays, after.gif.loopCount]).toEqual([
      6, 4, 3, 2,
    ]);
    expect(after.gif.truncated).toBe(false);
    // The background really is see-through, before and after.
    expect(after.frames[0]?.pixels[0]).toEqual(TRANSPARENT);
    // Both ways of writing a frame were used: only the rectangle that changes over an intact
    // picture, and a whole frame cleared after it where a pixel turns see-through (also before
    // the first frame comes round again).
    expect(after.gif.frames.map((f) => [f.left, f.top, f.width, f.height, f.disposal])).toEqual([
      [0, 0, 6, 4, 1],
      [1, 1, 2, 2, 1],
      [0, 0, 6, 4, 2],
      [0, 0, 6, 4, 1],
      [0, 0, 6, 4, 2],
    ]);
    expect(outcome.notes).toContain(
      'Some frames were stored with delays under 20 ms, which browsers show for 100 ms. They were written as 100 ms, so they play as before.',
    );
  });

  it('crops every frame exactly, by pixels', async () => {
    const source = await storyGif();
    const before = play(source);
    const outcome = await shrinkGif(
      source,
      options({ crop: true, cropBy: 'box', cropX: 1, cropY: 1, cropWidth: 4, cropHeight: 2 }),
    );
    const after = play(outcome.bytes);
    expect([after.gif.width, after.gif.height]).toEqual([4, 2]);
    expect(after.frames.map((f) => f.pixels)).toEqual(
      before.frames.map((f) => cropPixels(f.pixels, 6, 1, 1, 4, 2)),
    );
    expect(after.frames.map((f) => f.delayMs)).toEqual([100, 250, 30, 70, 100]);
    expect(after.gif.plays).toBe(3);
  });

  it('crops to a shape, at the middle or an end', async () => {
    const source = await storyGif();
    const before = play(source);
    const middle = play((await shrinkGif(source, options({ crop: true }))).bytes);
    expect(middle.frames.map((f) => f.pixels)).toEqual(
      before.frames.map((f) => cropPixels(f.pixels, 6, 1, 0, 4, 4)),
    );
    const end = play(
      (await shrinkGif(source, options({ crop: true, ratio: '2:1', position: 'end' }))).bytes,
    );
    expect([end.gif.width, end.gif.height]).toEqual([6, 3]);
    expect(end.frames.map((f) => f.pixels)).toEqual(
      before.frames.map((f) => cropPixels(f.pixels, 6, 0, 1, 6, 3)),
    );
  });

  it('keeps every Nth frame with the dropped frames’ time added, so one play lasts as long', async () => {
    const source = await storyGif();
    const before = play(source);
    const outcome = await shrinkGif(source, options({ keepEvery: 2 }));
    const after = play(outcome.bytes);
    expect(after.frames.map((f) => f.pixels)).toEqual(
      [0, 2, 4].map((i) => before.frames[i]?.pixels),
    );
    expect(after.frames.map((f) => f.delayMs)).toEqual([350, 100, 100]);
    expect(outcome.after.durationMs).toBe(outcome.before.durationMs);
    expect(outcome.before.durationMs).toBe(550);
    expect(after.gif.plays).toBe(3);
    expect(outcome.notes).toContain(
      'Every 2nd frame was kept, starting with the first: 3 of 5. Each shows for as long as the frames dropped after it, so one play lasts as long as before.',
    );

    const third = play((await shrinkGif(source, options({ keepEvery: 3 }))).bytes);
    expect(third.frames.map((f) => f.pixels)).toEqual([0, 3].map((i) => before.frames[i]?.pixels));
    expect(third.frames.map((f) => f.delayMs)).toEqual([380, 170]);
  });

  it('keeps the exact colors when they already fit the color count', async () => {
    const source = await storyGif();
    const before = play(source);
    // Six colors and see-through: seven entries.
    const outcome = await shrinkGif(source, options({ colors: 7 }));
    expect(play(outcome.bytes).frames.map((f) => f.pixels)).toEqual(
      before.frames.map((f) => f.pixels),
    );
    expect(outcome.after.colors).toBe(6);
    expect(outcome.notes.join(' ')).not.toMatch(/palette/);
  });

  it('combines crop, frame dropping and a fitting color count exactly', async () => {
    const source = await storyGif();
    const before = play(source);
    const after = play(
      (
        await shrinkGif(
          source,
          options({ crop: true, cropBy: 'box', cropX: 2, cropWidth: 3, keepEvery: 2, colors: 16 }),
        )
      ).bytes,
    );
    expect(after.frames.map((f) => f.pixels)).toEqual(
      [0, 2, 4].map((i) => cropPixels(before.frames[i]?.pixels ?? [], 6, 2, 0, 3, 4)),
    );
  });
});

/** A 40 × 30 picture whose 2 × 2 blocks are each one colour or see-through, moving each frame. */
function blockFrames(count: number): { rgba: Uint8ClampedArray; delayMs: number }[] {
  return Array.from({ length: count }, (_, n) => {
    const rgba = new Uint8ClampedArray(40 * 30 * 4);
    for (let y = 0; y < 30; y += 1) {
      for (let x = 0; x < 40; x += 1) {
        const bx = x >> 1;
        const by = y >> 1;
        if ((bx + n) % 5 === 0) continue; // see-through stripes
        const p = (y * 40 + x) * 4;
        rgba.set([(bx * 12 + n * 7) % 256, (by * 17) % 256, ((bx + by) * 9) % 256, 255], p);
      }
    }
    return { rgba, delayMs: 60 };
  });
}

async function blockGif(count: number): Promise<{ bytes: Uint8Array; frames: number[][][] }> {
  const source = blockFrames(count);
  // Exact palettes per frame, so the source pictures are known pixel for pixel.
  const frames: IndexedFrame[] = source.map(({ rgba, delayMs }) => {
    const palette: Palette = [[0, 0, 0]];
    const seen = new Map<number, number>();
    const indices = new Uint8Array(40 * 30);
    for (let p = 0; p < 1200; p += 1) {
      if (rgba[p * 4 + 3] === 0) continue;
      const key =
        ((rgba[p * 4] ?? 0) << 16) | ((rgba[p * 4 + 1] ?? 0) << 8) | (rgba[p * 4 + 2] ?? 0);
      let index = seen.get(key);
      if (index === undefined) {
        index = palette.length;
        seen.set(key, index);
        palette.push([rgba[p * 4] ?? 0, rgba[p * 4 + 1] ?? 0, rgba[p * 4 + 2] ?? 0]);
      }
      indices[p] = index;
    }
    return { width: 40, height: 30, indices, palette, transparentIndex: 0, delayMs };
  });
  const bytes = await encodeIndexedAnimation(frames, { plays: 0 });
  return { bytes, frames: play(bytes).frames.map((f) => f.pixels) };
}

describe('shrinkGif where the result cannot be exact', () => {
  it('halves the size exactly when every 2 × 2 block is one color, keeping see-through blocks', async () => {
    const { bytes, frames } = await blockGif(4);
    const outcome = await shrinkGif(bytes, options({ width: 20 }));
    const after = play(outcome.bytes);
    expect([after.gif.width, after.gif.height]).toEqual([20, 15]);
    expect(after.frames.map((f) => f.pixels)).toEqual(
      frames.map((pixels) =>
        Array.from({ length: 300 }, (_, p) => pixels[((p / 20) | 0) * 2 * 40 + (p % 20) * 2]),
      ),
    );
    expect(after.gif.plays).toBe(0);
  });

  it('scales by an uneven factor with every color between those of the pixels it covers', async () => {
    const { bytes, frames } = await blockGif(3);
    const after = play((await shrinkGif(bytes, options({ height: 13 }))).bytes);
    expect([after.gif.width, after.gif.height]).toEqual([17, 13]);
    const sx = 40 / 17;
    const sy = 30 / 13;
    after.frames.forEach((frame, n) => {
      frame.pixels.forEach((pixel, p) => {
        const x = p % 17;
        const y = (p - x) / 17;
        const covered: number[][] = [];
        for (let yy = Math.floor(y * sy); yy < Math.ceil((y + 1) * sy); yy += 1) {
          for (let xx = Math.floor(x * sx); xx < Math.ceil((x + 1) * sx); xx += 1) {
            covered.push(frames[n]?.[yy * 40 + xx] ?? []);
          }
        }
        const opaque = covered.filter((c) => c[3] === 255);
        if (pixel[3] === 0) {
          // See-through only where at least half the area was.
          expect(opaque.length).toBeLessThan(covered.length);
          return;
        }
        expect(opaque.length).toBeGreaterThan(0);
        for (let c = 0; c < 3; c += 1) {
          const values = opaque.map((o) => o[c] ?? 0);
          expect(pixel[c]).toBeGreaterThanOrEqual(Math.min(...values));
          expect(pixel[c]).toBeLessThanOrEqual(Math.max(...values));
        }
      });
    });
  });

  it('reduces colors to the count asked for, each close to the original, see-through kept', async () => {
    // 300 colors in a smooth ramp, a see-through column, three frames.
    const frames: IndexedFrame[] = [0, 1, 2].map((n) => {
      const palette: Palette = Array.from({ length: 255 }, (_, i) => [
        i,
        (i * 2 + n * 40) % 256,
        255 - i,
      ]);
      palette.push([0, 0, 0]);
      const indices = Uint8Array.from({ length: 30 * 20 }, (_, p) =>
        p % 30 === 0 ? 255 : (p * 7 + n) % 255,
      );
      return { width: 30, height: 20, indices, palette, transparentIndex: 255, delayMs: 80 };
    });
    const source = await encodeIndexedAnimation(frames, { plays: 0 });
    const before = play(source);
    const outcome = await shrinkGif(source, options({ colors: 16 }));
    const after = play(outcome.bytes);
    expect(outcome.after.colors).toBeLessThanOrEqual(15);
    for (const frame of readGif(outcome.bytes).frames) {
      expect(frame.palette.length / 3).toBeLessThanOrEqual(16);
    }
    let total = 0;
    let count = 0;
    after.frames.forEach((frame, n) => {
      frame.pixels.forEach((pixel, p) => {
        const was = before.frames[n]?.pixels[p] ?? [];
        expect(pixel[3]).toBe(was[3]);
        if (was[3] === 0) return;
        const distance = Math.hypot(
          (pixel[0] ?? 0) - (was[0] ?? 0),
          (pixel[1] ?? 0) - (was[1] ?? 0),
          (pixel[2] ?? 0) - (was[2] ?? 0),
        );
        // 16 colors spread over a cube of side 256 are about 100 apart; none is further than that.
        expect(distance).toBeLessThan(110);
        total += distance;
        count += 1;
      });
    });
    expect(total / count).toBeLessThan(40);
    expect(outcome.notes).toContain(
      'The frames as shown hold more colors than the limit, so each color was replaced with the nearest one in a smaller palette.',
    );
  });
});

describe('shrinkGif makes ordinary animations smaller', () => {
  /** An animation as a typical encoder writes it: whole frames, a palette each. */
  async function ordinaryGif(): Promise<Uint8Array> {
    const frames = Array.from({ length: 12 }, (_, n) => {
      const rgba = new Uint8Array(120 * 90 * 4);
      for (let p = 0; p < 120 * 90; p += 1) {
        const x = p % 120;
        const y = (p - x) / 120;
        const inBall = (x - 20 - n * 7) ** 2 + (y - 45) ** 2 < 15 ** 2;
        rgba.set(inBall ? [230, 80, 40, 255] : [x * 2, y * 2, 160, 255], p * 4);
      }
      return { rgba, delayMs: 80 };
    });
    return encodeGif(frames, {
      width: 120,
      height: 90,
      colors: 256,
      dither: 'none',
      palette: 'per-frame',
      plays: 0,
    });
  }

  it('is smaller at 128 colors, every frame kept, and says so', async () => {
    const source = await ordinaryGif();
    const outcome = await shrinkGif(source, options({ colors: 128 }));
    expect(outcome.bytes.length).toBeLessThan(source.length);
    expect(outcome.after.frames).toBe(12);
    expect(notSmaller(source.length, outcome.bytes.length)).toBe(false);
    expect(describeOutcome(outcome, source.length, outcome.bytes.length).summary?.text).toMatch(
      /^The new GIF is [\d.]+% smaller: /,
    );
  });

  it('is smaller at 480 pixels wide for a wider GIF', async () => {
    const frames = Array.from({ length: 4 }, (_, n) => ({
      rgba: Uint8Array.from({ length: 640 * 120 * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : ((i >> 2) % 640) / 3 + n * 10,
      ),
      delayMs: 100,
    }));
    const source = await encodeGif(frames, {
      width: 640,
      height: 120,
      colors: 64,
      dither: 'none',
      palette: 'shared',
      plays: 0,
    });
    const outcome = await shrinkGif(source, options({ width: 480 }));
    expect([outcome.after.width, outcome.after.height]).toEqual([480, 90]);
    expect(outcome.bytes.length).toBeLessThan(source.length);
  });
});

describe('shrinkGif with unusual files', () => {
  it('refuses a file that is not a GIF, and a damaged one, in words', async () => {
    await expect(shrinkGif(new TextEncoder().encode('hello'), options())).rejects.toThrow(
      'This file is not a GIF image.',
    );
    await expect(
      shrinkGif(Uint8Array.from([...new TextEncoder().encode('GIF89a'), 1, 0]), options()),
    ).rejects.toThrow('This GIF is damaged or incomplete, so it cannot be read.');
  });

  it('reads a GIF with no end marker as browsers do, and says so', async () => {
    const source = await storyGif();
    const trailerless = source.subarray(0, source.length - 1);
    expect(trailerless.length).toBe(source.length - 1);
    expect(endingOf(readGif(trailerless))).toBe('unmarked');
    const outcome = await shrinkGif(trailerless, options());
    expect(play(outcome.bytes).frames.map((f) => f.pixels)).toEqual(
      play(source).frames.map((f) => f.pixels),
    );
    expect(outcome.bytes[outcome.bytes.length - 1]).toBe(0x3b);
    expect(outcome.notes[0]).toBe(
      'This GIF has no end marker, or unreadable bytes after its last frame. Browsers play it anyway, and so does this tool: all 5 frames were read, and the new GIF ends properly.',
    );
  });

  it('uses what arrived of a GIF cut short in its last frame, and says so', async () => {
    const { bytes } = await blockGif(2);
    const cut = bytes.subarray(0, bytes.length - 40);
    expect(endingOf(readGif(cut))).toBe('cutShort');
    const outcome = await shrinkGif(cut, options());
    expect(outcome.after.frames).toBe(2);
    expect(outcome.notes[0]).toBe(
      'This GIF is cut short: frame 2 is incomplete. The part of it that arrived is used, and the rest of that frame shows what was under it.',
    );
  });

  it('handles a one-frame GIF and says there was nothing to drop', async () => {
    const still = await encodeIndexedAnimation([rect(3, 2, (x) => x)], { plays: 1 });
    const outcome = await shrinkGif(still, options({ keepEvery: 3 }));
    const after = play(outcome.bytes);
    expect(after.frames.map((f) => f.pixels)).toEqual(play(still).frames.map((f) => f.pixels));
    expect(after.gif.loopCount).toBeNull();
    expect(outcome.notes).toEqual([
      'This GIF has one frame: it is a still picture, and the new GIF is one too.',
      'With only one frame, there was no frame to drop.',
    ]);
  });

  it('writes a frame made entirely of see-through pixels', async () => {
    const source = await encodeIndexedAnimation(
      [rect(2, 2, () => 1, { dispose: 2 }), rect(2, 2, () => SEE, { dispose: 2 })],
      { plays: 0 },
    );
    const after = play((await shrinkGif(source, options())).bytes);
    expect(after.frames.map((f) => f.pixels)).toEqual(play(source).frames.map((f) => f.pixels));
    expect(after.frames[1]?.pixels).toEqual([TRANSPARENT, TRANSPARENT, TRANSPARENT, TRANSPARENT]);
  });

  it('writes identical frames as identical frames, with their own delays', async () => {
    const source = await encodeIndexedAnimation(
      [rect(2, 1, () => 1), rect(2, 1, () => 1, { delayMs: 40 }), rect(2, 1, () => 2)],
      { plays: 0 },
    );
    const after = play((await shrinkGif(source, options())).bytes);
    expect(after.frames.map((f) => f.delayMs)).toEqual([100, 40, 100]);
    expect(after.frames.map((f) => f.pixels)).toEqual(play(source).frames.map((f) => f.pixels));
  });

  it('reports progress up to the end and stops when cancelled', async () => {
    const source = await storyGif();
    const seen: number[] = [];
    await shrinkGif(source, options(), { onProgress: (fraction) => seen.push(fraction) });
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.every((f, i) => i === 0 || f >= (seen[i - 1] ?? 0))).toBe(true);
    expect(seen[seen.length - 1]).toBe(1);

    const controller = new AbortController();
    const run = shrinkGif(source, options(), {
      signal: controller.signal,
      onProgress: (fraction) => {
        if (fraction > 0.2) controller.abort();
      },
    });
    await expect(run).rejects.toSatisfy(isAbortError);
  });
});

const FACTS: SourceFacts = {
  width: 1000,
  height: 500,
  frames: 40,
  durationMs: 4000,
  plays: 0,
  ending: 'complete',
};

describe('planWork', () => {
  const refuse = (facts: SourceFacts, patch: Partial<Options>) => {
    try {
      planWork(facts, options(patch));
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      return [(error as ToolError).message, (error as ToolError).detail];
    }
    throw new Error('expected a refusal');
  };

  it('leaves everything as it is at the defaults', () => {
    expect(planWork(FACTS, options())).toEqual({
      crop: { x: 0, y: 0, width: 1000, height: 500 },
      width: 1000,
      height: 500,
      keepEvery: 1,
      colors: 256,
      frames: 40,
      notEnlarged: false,
    });
  });

  it('refuses more frames × pixels than the limit before anything is decoded', () => {
    const big = { ...FACTS, frames: 201 };
    expect(big.frames * big.width * big.height).toBeGreaterThan(MAX_WORK_PIXELS);
    expect(refuse(big, {})).toEqual([
      'This GIF is 201 frames of 1,000 × 500 pixels, too much to rebuild here.',
      'The limit is 100 million pixels across all frames (frames × width × height).',
    ]);
    expect(() => planWork({ ...FACTS, frames: 200 }, options())).not.toThrow();
  });

  it('refuses more than 1,000 frames out, and accepts them with frames dropped', () => {
    const many = { ...FACTS, width: 100, height: 100, frames: 2500 };
    expect(refuse(many, {})).toEqual([
      'The new GIF would have 2,500 frames; this tool writes at most 1,000.',
      'Keep every second frame, or every third, to make fewer.',
    ]);
    expect(planWork(many, options({ keepEvery: 3 })).frames).toBe(834);
  });

  it('refuses a crop that reaches outside the picture', () => {
    const [message] = refuse(FACTS, { crop: true, cropBy: 'box', cropX: 900, cropWidth: 200 });
    expect(message).toBe('The crop reaches outside the picture, which is 1,000 × 500 pixels.');
    expect(refuse(FACTS, { crop: true, cropBy: 'box', cropY: 500 })[0]).toMatch(/outside/);
    expect(
      planWork(FACTS, options({ crop: true, cropBy: 'box', cropX: 900, cropWidth: 100 })).crop,
    ).toEqual({ x: 900, y: 0, width: 100, height: 500 });
  });
});

describe('planWork for very wide pictures', () => {
  it('asks for a smaller size when a side would pass 4,096 pixels', () => {
    const wide = { ...FACTS, width: 8000, height: 100, frames: 2 };
    expect(() => planWork(wide, options())).toThrow(
      'The new GIF would be 8,000 × 100 pixels; this tool writes at most 4,096 pixels a side.',
    );
    expect(planWork(wide, options({ width: 4000 }))).toMatchObject({ width: 4000, height: 50 });
  });
});

describe('cropRect and outputSize', () => {
  it('fits a shape inside the picture at the middle, start or end', () => {
    const shape = (ratio: Options['ratio'], position: Options['position']) =>
      cropRect(1000, 500, options({ crop: true, ratio, position }));
    expect(shape('1:1', 'center')).toEqual({ x: 250, y: 0, width: 500, height: 500 });
    expect(shape('1:1', 'start')).toEqual({ x: 0, y: 0, width: 500, height: 500 });
    expect(shape('1:1', 'end')).toEqual({ x: 500, y: 0, width: 500, height: 500 });
    expect(shape('16:9', 'center')).toEqual({ x: 55, y: 0, width: 889, height: 500 });
    expect(shape('4:5', 'center')).toEqual({ x: 300, y: 0, width: 400, height: 500 });
    expect(cropRect(1000, 500, options())).toEqual({ x: 0, y: 0, width: 1000, height: 500 });
  });

  it('scales down to the width or height asked, keeping the shape, and never up', () => {
    const crop = { x: 0, y: 0, width: 1000, height: 500 };
    expect(outputSize(crop, { width: 480, height: 0 })).toEqual({
      width: 480,
      height: 240,
      notEnlarged: false,
    });
    expect(outputSize(crop, { width: 0, height: 100 })).toEqual({
      width: 200,
      height: 100,
      notEnlarged: false,
    });
    expect(outputSize(crop, { width: 400, height: 100 })).toMatchObject({
      width: 200,
      height: 100,
    });
    expect(outputSize(crop, { width: 400, height: 1000 })).toMatchObject({
      width: 400,
      height: 200,
    });
    expect(outputSize(crop, { width: 1, height: 0 })).toMatchObject({ width: 1, height: 1 });
    expect(outputSize(crop, { width: 0, height: 0 })).toEqual({
      width: 1000,
      height: 500,
      notEnlarged: false,
    });
    expect(outputSize(crop, { width: 1200, height: 0 })).toEqual({
      width: 1000,
      height: 500,
      notEnlarged: true,
    });
  });
});

describe('groupFrames', () => {
  it('adds dropped frames’ delays, as browsers show them, to the frame before', () => {
    expect(groupFrames([100, 0, 10, 50, 20], 2)).toEqual([
      { first: 0, delayMs: 200 },
      { first: 2, delayMs: 150 },
      { first: 4, delayMs: 20 },
    ]);
    expect(groupFrames([30, 30, 30], 1)).toEqual([
      { first: 0, delayMs: 30 },
      { first: 1, delayMs: 30 },
      { first: 2, delayMs: 30 },
    ]);
    expect(groupFrames([30, 30, 30], 20)).toEqual([{ first: 0, delayMs: 90 }]);
    expect(groupFrames([], 2)).toEqual([]);
  });

  it('keeps a frame rather than store a delay longer than a GIF can hold', () => {
    expect(groupFrames([600_000, 60_000, 10], 3)).toEqual([
      { first: 0, delayMs: 600_000 },
      { first: 1, delayMs: 60_100 },
    ]);
  });
});

describe('resampleFrame', () => {
  it('copies a crop exactly at the same size', () => {
    const rgba = Uint8ClampedArray.from({ length: 4 * 3 * 4 }, (_, i) => i);
    const out = resampleFrame(rgba, 4, { x: 1, y: 1, width: 2, height: 2 }, 2, 2);
    expect([...out]).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 36, 37, 38, 39, 40, 41, 42, 43]);
  });

  it('averages the opaque part and is see-through where more than half of the area is', () => {
    const red = [255, 0, 0, 255];
    const blue = [0, 0, 255, 255];
    const none = [0, 0, 0, 0];
    const rgba = Uint8ClampedArray.from([...red, ...blue, ...none, ...none, ...red, ...none]);
    const out = resampleFrame(rgba, 6, { x: 0, y: 0, width: 6, height: 1 }, 3, 1);
    expect([...out]).toEqual([128, 0, 128, 255, 0, 0, 0, 0, 255, 0, 0, 255]);
  });
});

describe('describeOutcome', () => {
  const outcome: Pick<Outcome, 'before' | 'after' | 'notes'> = {
    before: { ...FACTS },
    after: {
      width: 480,
      height: 240,
      frames: 20,
      durationMs: 4000,
      plays: 0,
      colors: 127,
      perFramePalettes: false,
    },
    notes: ['A note.'],
  };

  it('gives the sizes and the difference when smaller', () => {
    const readout = describeOutcome(outcome, 2_000_000, 1_500_000);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'The new GIF is 25% smaller: 1.43 MB instead of 1.91 MB.',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '1.43 MB',
      '1.91 MB',
      '488 KB less (−25%)',
    ]);
    expect(JSON.stringify(readout.sections)).toContain('1,000 × 500 → 480 × 240');
    expect(JSON.stringify(readout.sections)).toContain('127, one palette for every frame');
  });

  it('says in words when the result is not smaller, and advises the original', () => {
    const readout = describeOutcome(outcome, 1_000, 1_200);
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'The new GIF is not smaller: it is 1.17 KB, 200 B more than the original 1000 B.',
    });
    expect(JSON.stringify(readout.sections)).toContain('The original is the smaller file');
    expect(describeOutcome(outcome, 1_000, 1_000).summary?.text).toBe(
      'The new GIF is not smaller: it is 1000 B, the same size as the original.',
    );
    expect(notSmaller(1_000, 1_000)).toBe(true);
  });

  it('names the new file after the old one', () => {
    expect(outputName('cat.gif')).toBe('cat-resized.gif');
    expect(outputName('Party Time.GIF')).toBe('Party Time-resized.gif');
    expect(outputName('猫')).toBe('猫-resized.gif');
  });
});

/* Randomised: a few hundred small GIFs written byte by byte below (not by the engine's writer),
 * with partial rectangles, every disposal in every order, see-through colours, frames that turn
 * pixels see-through and back, first frames that do not cover the picture, delays of 0 and 10 ms,
 * global and local tables and interlaced frames. Each is composed frame by frame before and after
 * and compared pixel for pixel, delay for delay. */

type RawFrame = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Display order. */
  indices: number[];
  hundredths: number;
  disposal: number;
  transparentIndex: number | null;
  interlaced: boolean;
  local: number[][] | null;
};

/** A seeded generator, so a failure names the GIF that caused it. */
function random(seed: number) {
  let state = seed >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  return { next, int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)) };
}

/** LZW with literal codes only, cleared before the code width would grow: valid, if not small. */
function literalLzw(indices: number[], minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const width = minCodeSize + 1;
  const codes = [clear];
  indices.forEach((index, i) => {
    if (i > 0 && i % (clear - 2) === 0) codes.push(clear);
    codes.push(index);
  });
  codes.push(clear + 1);
  const out: number[] = [];
  let datum = 0;
  let bits = 0;
  for (const code of codes) {
    datum |= code << bits;
    bits += width;
    while (bits >= 8) {
      out.push(datum & 255);
      datum >>>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(datum & 255);
  return out;
}

function interlaceOrder(height: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ] as const) {
    for (let y = start; y < height; y += step) rows.push(y);
  }
  return rows;
}

function tableBytes(palette: number[][]): { bits: number; bytes: number[] } {
  const bits = Math.max(1, Math.ceil(Math.log2(palette.length)));
  const bytes: number[] = [];
  for (let i = 0; i < 1 << bits; i += 1) bytes.push(...(palette[i] ?? [0, 0, 0]));
  return { bits, bytes };
}

function rawGif(
  width: number,
  height: number,
  global: number[][] | null,
  loopCount: number | null,
  frames: RawFrame[],
): Uint8Array {
  const out: number[] = [...new TextEncoder().encode('GIF89a')];
  const u16 = (v: number) => out.push(v & 255, v >> 8);
  u16(width);
  u16(height);
  const table = global ? tableBytes(global) : null;
  out.push(table ? 0x80 | 0x70 | (table.bits - 1) : 0, 0, 0);
  if (table) out.push(...table.bytes);
  if (loopCount !== null) {
    out.push(0x21, 0xff, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1);
    u16(loopCount);
    out.push(0);
  }
  for (const frame of frames) {
    out.push(0x21, 0xf9, 4, (frame.disposal << 2) | (frame.transparentIndex === null ? 0 : 1));
    u16(frame.hundredths);
    out.push(frame.transparentIndex ?? 0, 0, 0x2c);
    u16(frame.left);
    u16(frame.top);
    u16(frame.width);
    u16(frame.height);
    const local = frame.local ? tableBytes(frame.local) : null;
    out.push((local ? 0x80 | (local.bits - 1) : 0) | (frame.interlaced ? 0x40 : 0));
    if (local) out.push(...local.bytes);
    const entries = 1 << (local ?? table ?? { bits: 1 }).bits;
    const minCodeSize = Math.max(2, Math.ceil(Math.log2(entries)));
    const rows = frame.interlaced
      ? interlaceOrder(frame.height)
      : Array.from({ length: frame.height }, (_, y) => y);
    const stored = rows.flatMap((y) => frame.indices.slice(y * frame.width, (y + 1) * frame.width));
    const data = literalLzw(stored, minCodeSize);
    out.push(minCodeSize);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

/** Colours drawn from a short list, so palettes share some and frames repeat what is under them. */
const SWATCHES = [
  [200, 30, 30],
  [30, 160, 60],
  [40, 70, 220],
  [250, 220, 40],
  [20, 20, 20],
  [240, 240, 240],
  [130, 20, 160],
  [0, 0, 0],
];

function randomGif(seed: number, maxFrames = 7): Uint8Array {
  const rnd = random(seed);
  const width = rnd.int(1, 6);
  const height = rnd.int(1, 6);
  const pick = () => SWATCHES[rnd.int(0, SWATCHES.length - 1)] ?? [0, 0, 0];
  const palette = () => Array.from({ length: rnd.int(2, 6) }, pick);
  const global = rnd.next() < 0.85 ? palette() : null;
  const count = rnd.next() < 0.15 ? 1 : rnd.int(2, maxFrames);
  const delays = [0, 1, 2, 3, 5, 10, 25];
  const frames: RawFrame[] = Array.from({ length: count }, (_, n) => {
    const local = !global || rnd.next() < 0.3 ? palette() : null;
    const colours = (local ?? global ?? []).length;
    // The first frame covers the picture two times in three; later ones are any rectangle.
    const covers = n === 0 && rnd.next() < 0.67;
    const w = covers ? width : rnd.int(1, width);
    const h = covers ? height : rnd.int(1, height);
    const left = covers ? 0 : rnd.int(0, width - w);
    const top = covers ? 0 : rnd.int(0, height - h);
    const transparentIndex = rnd.next() < 0.5 ? rnd.int(0, colours - 1) : null;
    return {
      left,
      top,
      width: w,
      height: h,
      indices: Array.from({ length: w * h }, () => rnd.int(0, colours - 1)),
      hundredths: delays[rnd.int(0, delays.length - 1)] ?? 0,
      disposal: rnd.int(0, 3),
      transparentIndex,
      interlaced: h > 1 && rnd.next() < 0.3,
      local,
    };
  });
  const loopCount = [null, 0, 1, 4][rnd.int(0, 3)] ?? null;
  return rawGif(width, height, global, loopCount, frames);
}

/** The output played twice in a row, as a viewer that does not clear the picture between plays. */
function playedTwice(bytes: Uint8Array) {
  const gif = readGif(bytes);
  return { ...gif, frames: [...gif.frames, ...gif.frames].map((f, index) => ({ ...f, index })) };
}

function pixelsOf(rgba: Uint8ClampedArray): number[][] {
  return Array.from({ length: rgba.length / 4 }, (_, p) => [...rgba.subarray(p * 4, p * 4 + 4)]);
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
/** Fewer GIFs with many frames. */
const LONG = Array.from({ length: 20 }, (_, i) => 1000 + i);

describe('shrinkGif on randomly made GIFs', () => {
  it('shows the same pictures at the same times, and again on the next play', async () => {
    for (const seed of [...SEEDS, ...LONG]) {
      const source = randomGif(seed, seed >= 1000 ? 60 : 7);
      const before = play(source);
      const outcome = await shrinkGif(source, options());
      const after = play(outcome.bytes);
      const label = `GIF ${seed}`;
      expect(
        after.frames.map((f) => f.pixels),
        label,
      ).toEqual(before.frames.map((f) => f.pixels));
      expect(
        after.frames.map((f) => f.delayMs),
        label,
      ).toEqual(before.frames.map((f) => shownDelayMs(f.delayMs)));
      expect([after.gif.width, after.gif.height, after.gif.plays], label).toEqual([
        before.gif.width,
        before.gif.height,
        before.gif.plays,
      ]);
      const twice = [...composeGif(playedTwice(outcome.bytes))].map((f) => pixelsOf(f.rgba));
      expect(twice, label).toEqual([...before.frames, ...before.frames].map((f) => f.pixels));
    }
  });

  it('crops, scales and keeps every Nth frame to the pictures and times expected', async () => {
    for (const seed of SEEDS) {
      const source = randomGif(seed);
      const before = play(source);
      const { width, height } = before.gif;
      const rnd = random(seed * 7919);
      const box = {
        x: rnd.int(0, width - 1),
        y: rnd.int(0, height - 1),
        width: 0,
        height: 0,
      };
      box.width = rnd.int(1, width - box.x);
      box.height = rnd.int(1, height - box.y);
      const scaleTo = rnd.int(1, box.width);
      const keepEvery = rnd.int(1, 4);
      const outcome = await shrinkGif(
        source,
        options({
          crop: true,
          cropBy: 'box',
          cropX: box.x,
          cropY: box.y,
          cropWidth: box.width,
          cropHeight: box.height,
          width: scaleTo,
          keepEvery,
        }),
      );
      const after = play(outcome.bytes);
      const label = `GIF ${seed}`;
      const size = outputSize(box, { width: scaleTo, height: 0 });
      const kept = before.gif.frames.map((_, n) => n).filter((n) => n % keepEvery === 0);
      const composed = [...composeGif(before.gif)];
      expect(
        after.frames.map((f) => f.pixels),
        label,
      ).toEqual(
        kept.map((n) =>
          pixelsOf(
            resampleFrame(
              composed[n]?.rgba ?? new Uint8ClampedArray(),
              width,
              box,
              size.width,
              size.height,
            ),
          ),
        ),
      );
      expect(
        after.frames.map((f) => f.delayMs),
        label,
      ).toEqual(
        kept.map((n) =>
          before.frames
            .slice(n, n + keepEvery)
            .reduce((sum, f) => sum + shownDelayMs(f.delayMs), 0),
        ),
      );
      expect(after.gif.plays, label).toBe(before.gif.plays);
      const twice = [...composeGif(playedTwice(outcome.bytes))].map((f) => pixelsOf(f.rgba));
      const once = after.frames.map((f) => f.pixels);
      expect(twice, label).toEqual([...once, ...once]);
    }
  });

  it('keeps see-through pixels and stays within the color count', async () => {
    for (const seed of SEEDS) {
      const source = randomGif(seed);
      const before = play(source);
      const colors = random(seed * 31).int(2, 4);
      const outcome = await shrinkGif(source, options({ colors }));
      const after = play(outcome.bytes);
      const label = `GIF ${seed}`;
      expect(
        after.frames.map((f) => f.delayMs),
        label,
      ).toEqual(before.frames.map((f) => shownDelayMs(f.delayMs)));
      after.frames.forEach((frame, n) => {
        const was = before.frames[n]?.pixels ?? [];
        expect(
          frame.pixels.map((p) => p[3]),
          label,
        ).toEqual(was.map((p) => p[3]));
        const opaque = (pixels: number[][]) =>
          new Set(pixels.filter((p) => p[3] !== 0).map((p) => p.join())).size;
        const seeThrough = frame.pixels.some((p) => p[3] === 0) ? 1 : 0;
        expect(opaque(frame.pixels) + seeThrough, label).toBeLessThanOrEqual(colors);
        // A picture that already fits the count comes through unchanged.
        if (opaque(was) + seeThrough <= colors && outcome.after.perFramePalettes) {
          expect(frame.pixels, label).toEqual(was);
        }
      });
      const twice = [...composeGif(playedTwice(outcome.bytes))].map((f) => pixelsOf(f.rgba));
      const once = after.frames.map((f) => f.pixels);
      expect(twice, label).toEqual([...once, ...once]);
    }
  });
});

describe('shrinkGif with a local color table', () => {
  it('keeps the colors exact at 256 when one frame brings a table of its own', async () => {
    // 200 colors in the global table, 200 others in the second frame's: never more than 200 at
    // once, though 400 in all.
    const shade = (n: number, base: number) => [base, n, 255 - n];
    const global = Array.from({ length: 200 }, (_, n) => shade(n, 10));
    const local = Array.from({ length: 200 }, (_, n) => shade(n, 90));
    const whole = (palette: number[][] | null, hundredths: number): RawFrame => ({
      left: 0,
      top: 0,
      width: 20,
      height: 10,
      indices: Array.from({ length: 200 }, (_, p) => p),
      hundredths,
      disposal: 1,
      transparentIndex: null,
      interlaced: false,
      local: palette,
    });
    const source = rawGif(20, 10, global, 0, [whole(null, 10), whole(local, 20)]);
    const outcome = await shrinkGif(source, options());
    expect(play(outcome.bytes).frames.map((f) => f.pixels)).toEqual(
      play(source).frames.map((f) => f.pixels),
    );
    expect(outcome.notes.join(' ')).not.toMatch(/nearest/);
  });
});

const FULL_ROW = { x: 0, y: 0, width: 2, height: 1 };

describe('the copy about scaling', () => {
  it('says a new pixel is see-through only where more than half of its area was, as it is', () => {
    const red = [255, 0, 0, 255];
    const none = [0, 0, 0, 0];
    const half = resampleFrame(Uint8ClampedArray.from([...red, ...none]), 2, FULL_ROW, 1, 1);
    const most = resampleFrame(
      Uint8ClampedArray.from([...red, ...none, ...none]),
      3,
      { ...FULL_ROW, width: 3 },
      1,
      1,
    );
    expect([[...half], [...most]]).toEqual([red, none]);
    const answer = meta.faq.find((item) => item.q.includes('transparent background'))?.a ?? '';
    expect(answer).toMatch(/see-through if more than half of the area it covers was/);
  });
});

/** The one condition the copy gives for colors staying exact at 256 without scaling. */
const EXACT_WHEN =
  'all the frames as shown use at most 256 colors between them, see-through counting as one';

describe('the copy for the color count', () => {
  const all = Array.from({ length: 256 }, (_, n) => [n, (n * 7) % 256, 255 - n]);
  const frame = (patch: Partial<RawFrame>): RawFrame => ({
    left: 0,
    top: 0,
    width: 16,
    height: 16,
    indices: Array.from({ length: 256 }, (_, p) => p),
    hundredths: 10,
    disposal: 1,
    transparentIndex: null,
    interlaced: false,
    local: null,
    ...patch,
  });
  const reduced =
    'The frames as shown hold more colors than the limit, so each color was replaced with the nearest one in a smaller palette.';
  const exact = async (source: Uint8Array) => {
    const outcome = await shrinkGif(source, options());
    const same =
      JSON.stringify(play(outcome.bytes).frames.map((f) => f.pixels)) ===
      JSON.stringify(play(source).frames.map((f) => f.pixels));
    return { same, noted: outcome.notes.includes(reduced) };
  };

  it('keeps colors exact at 256 without scaling exactly when the copy says it does', async () => {
    // 255 colors and a see-through column: within the condition, so exact.
    const fits = rawGif(17, 16, all, 0, [
      frame({ indices: Array.from({ length: 256 }, (_, p) => p % 255) }),
    ]);
    expect(await exact(fits)).toEqual({ same: true, noted: false });
    // All 256 colors and a see-through column, no scaling: past it, so reduced.
    expect(await exact(rawGif(17, 16, all, 0, [frame({})]))).toEqual({ same: false, noted: true });
    // Each frame as shown fits one palette (256 colors; then 1 color and see-through), but not
    // all of them together: reduced, so the copy must not promise exact colors per frame.
    const apart = rawGif(16, 16, all, 0, [
      frame({ disposal: 2 }),
      frame({ width: 1, height: 1, indices: [0] }),
    ]);
    expect(await exact(apart)).toEqual({ same: false, noted: true });
    // A partial frame with its own table drawn over another table's colors: more than 256 at
    // once, so reduced.
    const local = Array.from({ length: 4 }, (_, n) => [n, 0, 200]);
    // The last two rows repeat the first two, so the 2 × 2 frame covers repeats: 260 colors at once.
    const over = rawGif(16, 18, all, 0, [
      frame({ height: 18, indices: Array.from({ length: 288 }, (_, p) => p % 256) }),
      frame({ top: 16, width: 2, height: 2, indices: [0, 1, 2, 3], local }),
    ]);
    expect(await exact(over)).toEqual({ same: false, noted: true });

    expect(fields.colors.help).toContain(EXACT_WHEN);
    expect(fields.colors.help).toMatch(/scaling down blends in new colors/i);
    const faq = meta.faq.find((item) => item.q.startsWith('Why do the colors'))?.a ?? '';
    expect(faq).toContain(EXACT_WHEN);
    expect(meta.howItWorks?.join(' ')).toContain('see-through counting as one');
  });

  it('says that scaling down blends in new colors, which are then reduced', async () => {
    const palette = Array.from({ length: 255 }, (_, n) => [n, (n * 7) % 256, 255 - n]);
    const indices = Uint8Array.from({ length: 40 * 30 }, (_, p) => (p * 37) % 255);
    const source = await encodeIndexedAnimation(
      [{ width: 40, height: 30, indices, palette, delayMs: 100 }],
      { plays: 1 },
    );
    const outcome = await shrinkGif(source, options({ width: 27 }));
    expect(outcome.notes).toContain(
      'Making the picture smaller blends neighbouring pixels into new colors, so the colors were then reduced to fit a GIF palette.',
    );
  });
});

describe('the work limit', () => {
  it('refuses a GIF over it from its structure, before any frame is decoded', async () => {
    // Seven 4,000 × 4,000 frames whose data could not be decoded at all (code size 12): only a
    // refusal made from the blocks alone can name the work limit.
    const head = [
      ...new TextEncoder().encode('GIF89a'),
      160,
      15,
      160,
      15,
      0x80,
      0,
      0,
      1,
      2,
      3,
      4,
      5,
      6,
    ];
    const frame = [0x2c, 0, 0, 0, 0, 160, 15, 160, 15, 0, 12, 1, 0, 0];
    const bytes = Uint8Array.from([
      ...head,
      ...Array.from({ length: 7 }, () => frame).flat(),
      0x3b,
    ]);
    const { facts } = readSource(bytes);
    expect([facts.frames, facts.width, facts.height]).toEqual([7, 4000, 4000]);
    expect(() => planWork(facts, options())).toThrow(
      'This GIF is 7 frames of 4,000 × 4,000 pixels, too much to rebuild here.',
    );
    await expect(shrinkGif(bytes, options())).rejects.toThrow(/too much to rebuild here/);
  });
});
