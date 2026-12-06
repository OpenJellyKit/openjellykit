import { describe, expect, it } from 'vitest';
import { composeGif, readGif } from '@/engines/gif-decode';
import { ToolError } from '@/lib/errors';
import {
  addTextToGif,
  blendStamp,
  BLINK_MS,
  checkBudget,
  flatten,
  makeSampleGif,
  MAX_TOTAL_PIXELS,
  outputName,
  parseHex,
  planMotion,
  planStamp,
  previewFrame,
  readEditableGif,
  resolveRange,
  restingPosition,
  summarize,
  textShows,
  textSummary,
  type JobSettings,
  type StampImage,
} from './logic';
import { s } from './strings';

/* -------------------------------------------------------------------------------------------- */
/* A tiny GIF writer for the tests, so every structure below is built here, byte by byte.        */
/* -------------------------------------------------------------------------------------------- */

type TestFrame = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Palette indices, row by row. May be shorter than the frame, as in a damaged file. */
  indices: number[];
  /** Hundredths of a second. */
  delayCs: number;
  disposal?: 0 | 1 | 2 | 3;
  transparent?: number;
};

type TestGif = {
  width: number;
  height: number;
  /** Four RGB colours, the global table. */
  palette: number[];
  /** null writes no loop block. */
  loop: number | null;
  frames: TestFrame[];
};

/** LZW with a clear code before every pair of indices, so the code width never grows. */
function lzw(indices: number[]): number[] {
  const clear = 4;
  const codes: number[] = [];
  for (let i = 0; i < indices.length; i += 2) codes.push(clear, ...indices.slice(i, i + 2));
  codes.push(clear + 1);
  const out: number[] = [];
  let datum = 0;
  let bits = 0;
  for (const value of codes) {
    datum |= value << bits;
    bits += 3;
    while (bits >= 8) {
      out.push(datum & 0xff);
      datum >>>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(datum & 0xff);
  return out;
}

const u16 = (value: number) => [value & 0xff, (value >> 8) & 0xff];

function buildGif(spec: TestGif): Uint8Array {
  const bytes: number[] = [...new TextEncoder().encode('GIF89a')];
  bytes.push(...u16(spec.width), ...u16(spec.height), 0xf1, 0, 0, ...spec.palette);
  if (spec.loop !== null) {
    bytes.push(0x21, 0xff, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1);
    bytes.push(...u16(spec.loop), 0);
  }
  for (const frame of spec.frames) {
    const flags = ((frame.disposal ?? 0) << 2) | (frame.transparent === undefined ? 0 : 1);
    bytes.push(0x21, 0xf9, 4, flags, ...u16(frame.delayCs), frame.transparent ?? 0, 0);
    bytes.push(0x2c, ...u16(frame.left), ...u16(frame.top));
    bytes.push(...u16(frame.width), ...u16(frame.height), 0, 2);
    const data = lzw(frame.indices);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      bytes.push(part.length, ...part);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const BLACK = [0, 0, 0];

/**
 * 4 × 3. Frame 1 fills it red. Frame 2 puts green at (1,1) and leaves (2,1) see-through, then is
 * cleared (disposal 2), with no delay. Frame 3 puts blue at (0,0) and is then restored (disposal
 * 3). Frame 4 puts black at (3,2) and shows for two seconds. Loop count 3: four plays.
 */
function fixture(loop: number | null = 3): Uint8Array {
  return buildGif({
    width: 4,
    height: 3,
    palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
    loop,
    frames: [
      {
        left: 0,
        top: 0,
        width: 4,
        height: 3,
        indices: Array(12).fill(0),
        delayCs: 10,
        disposal: 1,
      },
      {
        left: 1,
        top: 1,
        width: 2,
        height: 1,
        indices: [1, 3],
        delayCs: 0,
        disposal: 2,
        transparent: 3,
      },
      { left: 0, top: 0, width: 1, height: 1, indices: [2], delayCs: 5, disposal: 3 },
      { left: 3, top: 2, width: 1, height: 1, indices: [3], delayCs: 200, disposal: 1 },
    ],
  });
}

function pixel(rgba: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const p = (y * width + x) * 4;
  return [rgba[p] ?? -1, rgba[p + 1] ?? -1, rgba[p + 2] ?? -1];
}

function near(actual: number[], expected: number[], tolerance = 12): boolean {
  return actual.every((value, i) => Math.abs(value - (expected[i] ?? 0)) <= tolerance);
}

/** A solid, fully opaque block of one colour standing in for drawn text. */
function block(width: number, height: number, color: number[], alpha = 255): StampImage {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    rgba.set([color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, alpha], p * 4);
  }
  return { rgba, width, height };
}

const settings = (patch: Partial<JobSettings> = {}): JobSettings => ({
  range: { from: 0, to: 3 },
  motion: 'none',
  rest: { x: 0, y: 0 },
  background: '#ffffff',
  palette: 'shared',
  dither: false,
  ...patch,
});

function decodeAll(bytes: Uint8Array) {
  const gif = readGif(bytes);
  return { gif, frames: [...composeGif(gif)] };
}

async function expectToolError(run: () => unknown, message: string) {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    expect((error as Error).message).toBe(message);
    return;
  }
  throw new Error('expected a ToolError');
}

/* -------------------------------------------------------------------------------------------- */

describe('the fixture', () => {
  it('composes as a browser shows it', () => {
    const { gif, frames } = decodeAll(fixture());
    expect(gif.plays).toBe(4);
    expect(frames.map((f) => f.delayMs)).toEqual([100, 0, 50, 2000]);
    expect(frames[1]?.rgba[(1 * 4 + 2) * 4 + 3]).toBe(255); // (2,1) still red under the see-through pixel
    expect(frames[2]?.rgba[(1 * 4 + 1) * 4 + 3]).toBe(0); // cleared by disposal 2
  });
});

describe('addTextToGif keeps the animation and its timing', () => {
  it('keeps the frame count, every delay (zero shown as 100 ms) and the play count', async () => {
    const { bytes, report } = await addTextToGif(fixture(), settings(), block(1, 1, BLUE));
    const { gif } = decodeAll(bytes);
    expect(gif.frames).toHaveLength(4);
    expect(gif.frames.map((f) => f.delayMs)).toEqual([100, 100, 50, 2000]);
    expect(gif.plays).toBe(4);
    expect(gif.width).toBe(4);
    expect(gif.height).toBe(3);
    expect(report).toMatchObject({ frames: 4, plays: 4, raisedDelays: 1, hadTransparency: true });
  });

  it('keeps no loop block as one play, and forever as forever', async () => {
    const once = await addTextToGif(fixture(null), settings(), block(1, 1, BLUE));
    expect(readGif(once.bytes).plays).toBe(1);
    expect(readGif(once.bytes).loopCount).toBeNull();
    const forever = await addTextToGif(fixture(0), settings(), block(1, 1, BLUE));
    expect(readGif(forever.bytes).plays).toBe(0);
  });

  it('shows each frame as composed, see-through parts on the background, text only in range', async () => {
    const stamp = block(2, 1, BLUE);
    const { bytes, report } = await addTextToGif(
      fixture(),
      settings({ range: { from: 1, to: 2 }, rest: { x: 2, y: 2 }, background: '#00ff00' }),
      stamp,
    );
    expect(report.hadTransparency).toBe(true);
    const { frames } = decodeAll(bytes);
    const at = (n: number, x: number, y: number) =>
      pixel(frames[n]?.rgba ?? new Uint8ClampedArray(), 4, x, y);
    // Frame 1: all red, no text.
    expect(near(at(0, 2, 2), RED)).toBe(true);
    expect(near(at(0, 3, 2), RED)).toBe(true);
    expect(near(at(0, 1, 1), RED)).toBe(true);
    // Frame 2: green at (1,1), red kept under the see-through pixel, text at (2,2) and (3,2).
    expect(near(at(1, 1, 1), GREEN)).toBe(true);
    expect(near(at(1, 2, 1), RED)).toBe(true);
    expect(near(at(1, 2, 2), BLUE)).toBe(true);
    expect(near(at(1, 3, 2), BLUE)).toBe(true);
    // Frame 3: the cleared area shows the background, blue at (0,0), text again.
    expect(near(at(2, 1, 1), GREEN)).toBe(true);
    expect(near(at(2, 2, 1), GREEN)).toBe(true);
    expect(near(at(2, 0, 0), BLUE)).toBe(true);
    expect(near(at(2, 2, 2), BLUE)).toBe(true);
    // Frame 4: (0,0) restored to red, black at (3,2), no text: (2,2) is red again.
    expect(near(at(3, 0, 0), RED)).toBe(true);
    expect(near(at(3, 3, 2), BLACK)).toBe(true);
    expect(near(at(3, 2, 2), RED)).toBe(true);
    expect(near(at(3, 1, 1), GREEN)).toBe(true);
  });

  it('matches the decoder’s own composition, frame by frame, outside the text', async () => {
    const source = fixture();
    const expected = [...composeGif(readGif(source))].map((f) => {
      flatten(f.rgba, [255, 255, 255]);
      return f.rgba;
    });
    const { bytes } = await addTextToGif(
      source,
      settings({ range: { from: 0, to: 0 } }),
      block(1, 1, BLUE),
    );
    const { frames } = decodeAll(bytes);
    frames.forEach((frame, n) => {
      for (let y = 0; y < 3; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          if (n === 0 && x === 0 && y === 0) continue;
          expect(
            near(
              pixel(frame.rgba, 4, x, y),
              pixel(expected[n] ?? new Uint8ClampedArray(), 4, x, y),
            ),
          ).toBe(true);
        }
      }
    });
  });

  it('keeps the text colour crisp with a steady palette, and works per frame with dither', async () => {
    const picture = buildGif({
      width: 8,
      height: 2,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: 0,
      frames: [0, 1].map((n) => ({
        left: 0,
        top: 0,
        width: 8,
        height: 2,
        indices: Array(16).fill(n),
        delayCs: 4,
      })),
    });
    const white = block(3, 1, [255, 255, 255]);
    for (const patch of [{}, { palette: 'per-frame' as const, dither: true }]) {
      const { bytes } = await addTextToGif(
        picture,
        settings({ range: { from: 0, to: 1 }, rest: { x: 2, y: 1 }, ...patch }),
        white,
      );
      const { frames } = decodeAll(bytes);
      expect(frames.map((f) => f.delayMs)).toEqual([40, 40]);
      expect(
        near(pixel(frames[0]?.rgba ?? new Uint8ClampedArray(), 8, 3, 1), [255, 255, 255], 4),
      ).toBe(true);
      expect(
        near(pixel(frames[1]?.rgba ?? new Uint8ClampedArray(), 8, 3, 1), [255, 255, 255], 4),
      ).toBe(true);
      expect(near(pixel(frames[1]?.rgba ?? new Uint8ClampedArray(), 8, 3, 0), GREEN, 4)).toBe(true);
    }
  });

  it('works on a GIF with one frame', async () => {
    const still = buildGif({
      width: 2,
      height: 2,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: null,
      frames: [{ left: 0, top: 0, width: 2, height: 2, indices: [0, 1, 2, 3], delayCs: 0 }],
    });
    const { bytes, report } = await addTextToGif(
      still,
      settings({ range: { from: 0, to: 0 } }),
      block(1, 1, BLACK),
    );
    const gif = readGif(bytes);
    expect(gif.frames).toHaveLength(1);
    expect(report.hadTransparency).toBe(false);
    expect(
      near(pixel([...composeGif(gif)][0]?.rgba ?? new Uint8ClampedArray(), 2, 0, 0), BLACK),
    ).toBe(true);
  });

  it('keeps what arrived of a truncated GIF and says so', async () => {
    const whole = fixture();
    const cut = whole.subarray(0, whole.length - 12);
    const { bytes, report } = await addTextToGif(
      cut,
      settings({ range: { from: 0, to: 0 } }),
      block(1, 1, BLUE),
    );
    expect(report.truncated).toBe(true);
    expect(readGif(bytes).frames.length).toBe(report.frames);
    expect(report.frames).toBeGreaterThanOrEqual(3);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      addTextToGif(fixture(), settings(), block(1, 1, BLUE), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('reports progress from 0 to 1, frame by frame', async () => {
    const seen: [number, number | null][] = [];
    await addTextToGif(fixture(), settings(), block(1, 1, BLUE), {
      onProgress: (fraction, frame) => seen.push([fraction, frame]),
    });
    expect(seen.slice(0, 4).map(([, frame]) => frame)).toEqual([1, 2, 3, 4]);
    expect(seen.at(-1)?.[0]).toBeCloseTo(1);
    expect(seen.every(([fraction], i) => i === 0 || fraction >= (seen[i - 1]?.[0] ?? 0))).toBe(
      true,
    );
  });
});

describe('hostile input', () => {
  it('refuses a file that is not a GIF, and an empty one', async () => {
    await expect(
      addTextToGif(new TextEncoder().encode('hello, not a gif'), settings(), block(1, 1, BLUE)),
    ).rejects.toBeInstanceOf(ToolError);
    expect(() => readEditableGif(new Uint8Array(0))).toThrow(ToolError);
  });

  it('refuses more frames than the encoder takes (5,000 tiny frames)', async () => {
    const many = buildGif({
      width: 1,
      height: 1,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: 0,
      frames: Array.from({ length: 5000 }, () => ({
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        indices: [0],
        delayCs: 2,
      })),
    });
    await expectToolError(() => readEditableGif(many), s.tooManyFrames(1000));
  });

  it('refuses a picture wider than the encoder writes, and one too large to decode', async () => {
    const wide = buildGif({
      width: 5000,
      height: 2,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: null,
      frames: [{ left: 0, top: 0, width: 1, height: 1, indices: [0], delayCs: 10 }],
    });
    await expectToolError(() => readEditableGif(wide), s.tooWide(5000, 2, 4096));
    const huge = buildGif({
      width: 20000,
      height: 20000,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: null,
      frames: [{ left: 0, top: 0, width: 20000, height: 20000, indices: [0], delayCs: 10 }],
    });
    expect(() => readEditableGif(huge)).toThrow(ToolError);
  });

  it('refuses frames × width × height over the memory budget before decoding', async () => {
    const heavy = buildGif({
      width: 300,
      height: 300,
      palette: [...RED, ...GREEN, ...BLUE, ...BLACK],
      loop: 0,
      frames: Array.from({ length: 400 }, () => ({
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        indices: [0],
        delayCs: 5,
      })),
    });
    await expectToolError(() => readEditableGif(heavy), s.tooMuch(400, 300, 300, 30));
    expect(() =>
      checkBudget({ width: 1000, height: 1000, frames: Array(30), capped: false } as never),
    ).not.toThrow();
    expect(() =>
      checkBudget({ width: 1000, height: 1000, frames: Array(31), capped: false } as never),
    ).toThrow(ToolError);
    expect(MAX_TOTAL_PIXELS).toBe(30_000_000);
  });

  it('summarises with delays as shown', () => {
    const summary = summarize(readEditableGif(fixture()));
    expect(summary).toEqual({
      width: 4,
      height: 3,
      frames: 4,
      plays: 4,
      delaysMs: [100, 100, 50, 2000],
      durationMs: 2250,
      truncated: false,
    });
  });
});

describe('resolveRange', () => {
  it('takes every frame, or the range typed (1-based to 0-based)', () => {
    expect(resolveRange({ frames: 'all', from: 9, to: 2 }, 5)).toEqual({ from: 0, to: 4 });
    expect(resolveRange({ frames: 'range', from: 2, to: 4 }, 5)).toEqual({ from: 1, to: 3 });
    expect(resolveRange({ frames: 'range', from: 5, to: 5 }, 5)).toEqual({ from: 4, to: 4 });
    expect(resolveRange({ frames: 'range', from: 1.4, to: 2.6 }, 5)).toEqual({ from: 0, to: 2 });
  });

  it('says in words when the range is outside the file or backwards', async () => {
    await expectToolError(
      () => resolveRange({ frames: 'range', from: 6, to: 8 }, 5),
      s.rangeStartsAfter(6, 5),
    );
    await expectToolError(
      () => resolveRange({ frames: 'range', from: 2, to: 8 }, 5),
      s.rangeEndsAfter(8, 5),
    );
    await expectToolError(
      () => resolveRange({ frames: 'range', from: 4, to: 2 }, 5),
      s.rangeBackwards,
    );
    expect(s.rangeStartsAfter(6, 1)).toBe(
      'The range starts at frame 6, but this GIF has only 1 frame.',
    );
  });
});

describe('planMotion', () => {
  const picture = { width: 100, height: 50 };
  const stamp = { width: 20, height: 10 };
  const rest = { x: 40, y: 30 };
  const delays = Array(10).fill(100);

  it('stays put, and only inside the range', () => {
    const plan = planMotion('none', { from: 2, to: 4 }, delays, rest, stamp, picture);
    expect(plan.map((p) => p !== null)).toEqual([
      false,
      false,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(plan[3]).toEqual({ x: 40, y: 30, opacity: 1 });
  });

  it('scrolls right to left across the whole width at an even pace', () => {
    const plan = planMotion(
      'scroll-left',
      { from: 0, to: 3 },
      delays.slice(0, 4),
      rest,
      stamp,
      picture,
    );
    // From x = 100 (just off the right) to -20 (just off the left), 120 px over 4 steps, mid-step.
    expect(plan.map((p) => p?.x)).toEqual([85, 55, 25, -5]);
    expect(plan.every((p) => p?.y === 30)).toBe(true);
  });

  it('scrolls left to right as the mirror image', () => {
    const plan = planMotion(
      'scroll-right',
      { from: 0, to: 3 },
      delays.slice(0, 4),
      rest,
      stamp,
      picture,
    );
    expect(plan.map((p) => p?.x)).toEqual([-5, 25, 55, 85]);
  });

  it('slides in from the left over the first half of the range, then rests', () => {
    const plan = planMotion(
      'slide-left',
      { from: 1, to: 6 },
      delays.slice(0, 7),
      rest,
      stamp,
      picture,
    );
    // Six frames: three to arrive, from -20 to 40.
    expect(plan.map((p) => p?.x)).toEqual([undefined, 0, 20, 40, 40, 40, 40]);
  });

  it('slides up from below', () => {
    const plan = planMotion(
      'slide-up',
      { from: 0, to: 3 },
      delays.slice(0, 4),
      rest,
      stamp,
      picture,
    );
    // From y = 50 to 30 over two frames.
    expect(plan.map((p) => p?.y)).toEqual([40, 30, 30, 30]);
    expect(plan.every((p) => p?.x === 40)).toBe(true);
  });

  it('fades in over the first half of the range', () => {
    const plan = planMotion(
      'fade-in',
      { from: 0, to: 7 },
      delays.slice(0, 8),
      rest,
      stamp,
      picture,
    );
    expect(plan.map((p) => p?.opacity)).toEqual([0.25, 0.5, 0.75, 1, 1, 1, 1, 1]);
  });

  it('blinks by time, half a second on and half off, whatever the frame delays', () => {
    const plan = planMotion(
      'blink',
      { from: 0, to: 5 },
      [250, 250, 250, 250, 500, 100],
      rest,
      stamp,
      picture,
    );
    // Starts at 0, 250 (on), 500, 750 (off), 1000 (on), 1500 (off).
    expect(plan.map((p) => p !== null)).toEqual([true, true, false, false, true, false]);
    expect(BLINK_MS).toBe(500);
  });

  it('gives one frame in range a placement for every motion', () => {
    for (const motion of [
      'none',
      'scroll-left',
      'scroll-right',
      'slide-left',
      'slide-up',
      'fade-in',
      'blink',
    ] as const) {
      const plan = planMotion(motion, { from: 0, to: 0 }, [100], rest, stamp, picture);
      expect(plan[0]).not.toBeNull();
    }
    expect(planMotion('fade-in', { from: 0, to: 0 }, [100], rest, stamp, picture)[0]?.opacity).toBe(
      1,
    );
  });
});

describe('planStamp and restingPosition', () => {
  // Every grapheme is 10 px wide at size 20, scaled with the size.
  const measure = (text: string, size: number) =>
    Array.from(new Intl.Segmenter().segment(text)).length * size * 0.5;
  const base = {
    text: 'Hello',
    size: 10,
    outline: 10,
    position: 'bottom' as const,
    motion: 'none' as const,
  };
  const picture = { width: 200, height: 100 };

  it('sizes the text from the width and pads the layer for the outline', () => {
    const plan = planStamp(base, picture, measure);
    expect(plan.fontSize).toBe(20);
    expect(plan.lines).toEqual(['Hello']);
    expect(plan.blockWidth).toBe(50);
    expect(plan.blockHeight).toBeCloseTo(24);
    expect(plan.outlineWidth).toBe(2);
    expect(plan.pad).toBe(8);
    expect(plan.width).toBe(66);
    expect(plan.height).toBe(40);
    expect(plan.align).toBe('center');
    expect(plan.cutOff).toBe(false);
  });

  it('places the layer at the anchor inside the margin, then nudges it', () => {
    const plan = planStamp(base, picture, measure);
    // Margin 4; bottom centre: block at x = 75, y = 100 - 4 - 24 = 72; layer 8 px further out.
    expect(restingPosition({ position: 'bottom', offsetX: 0, offsetY: 0 }, picture, plan)).toEqual({
      x: 67,
      y: 64,
    });
    expect(
      restingPosition({ position: 'top-left', offsetX: 10, offsetY: -5 }, picture, plan),
    ).toEqual({ x: 16, y: -9 });
    expect(planStamp({ ...base, position: 'top-right' }, picture, measure).align).toBe('right');
    expect(planStamp({ ...base, position: 'left' }, picture, measure).align).toBe('left');
  });

  it('wraps to the picture, but keeps scrolling text on the lines typed', () => {
    const long = { ...base, text: 'one two three four five six seven' };
    expect(planStamp(long, picture, measure).lines.length).toBeGreaterThan(1);
    expect(planStamp({ ...long, motion: 'scroll-left' }, picture, measure).lines).toEqual([
      long.text,
    ]);
    expect(
      planStamp({ ...long, text: 'a\nb', motion: 'scroll-left' }, picture, measure).lines,
    ).toEqual(['a', 'b']);
  });

  it('handles emoji, CJK, right-to-left text and combining marks as whole characters', () => {
    const text = '👩‍👩‍👧 東京 שלום é';
    const plan = planStamp({ ...base, text }, picture, measure);
    expect(plan.lines.join(' ')).toBe(text);
    const narrow = planStamp(
      { ...base, text: '東京大阪名古屋札幌福岡', size: 20 },
      { width: 100, height: 400 },
      measure,
    );
    expect(narrow.lines.every((line) => !line.includes('�'))).toBe(true);
    expect(narrow.lines.length).toBeGreaterThan(1);
  });

  it('refuses empty text in words', async () => {
    await expectToolError(() => planStamp({ ...base, text: '' }, picture, measure), s.noText);
    await expectToolError(() => planStamp({ ...base, text: ' \n\t ' }, picture, measure), s.noText);
  });

  it('flags text larger than the picture, and refuses a layer no canvas can hold', async () => {
    const big = planStamp(
      { ...base, size: 40, text: 'a b c d e f g h' },
      { width: 100, height: 30 },
      measure,
    );
    expect(big.cutOff).toBe(true);
    await expectToolError(
      () =>
        planStamp(
          { ...base, size: 40, motion: 'scroll-left', text: 'x'.repeat(300) },
          { width: 4096, height: 100 },
          measure,
        ),
      s.textTooLarge,
    );
  });
});

describe('pixels', () => {
  it('flattens see-through pixels onto the background and says so', () => {
    const rgba = new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 0, 200, 100, 0, 128]);
    expect(flatten(rgba, [0, 0, 255])).toBe(true);
    expect([...rgba]).toEqual([10, 20, 30, 255, 0, 0, 255, 255, 100, 50, 127, 255]);
    expect(flatten(new Uint8ClampedArray([1, 2, 3, 255]), [0, 0, 0])).toBe(false);
  });

  it('blends the text layer with its alpha and opacity, cut off at the edges', () => {
    const target = new Uint8ClampedArray(3 * 2 * 4).fill(0);
    for (let i = 3; i < target.length; i += 4) target[i] = 255;
    blendStamp(target, { width: 3, height: 2 }, block(2, 2, [200, 100, 50], 255), {
      x: 2,
      y: 1,
      opacity: 0.5,
    });
    expect(pixel(target, 3, 2, 1)).toEqual([100, 50, 25]);
    expect(pixel(target, 1, 1, 0)).toEqual([0, 0, 0]);
    blendStamp(target, { width: 3, height: 2 }, block(2, 2, [255, 255, 255], 0), {
      x: 0,
      y: 0,
      opacity: 1,
    });
    expect(pixel(target, 3, 0, 0)).toEqual([0, 0, 0]);
    blendStamp(target, { width: 3, height: 2 }, block(5, 5, [255, 255, 255]), {
      x: -2,
      y: -2,
      opacity: 1,
    });
    expect(pixel(target, 3, 0, 0)).toEqual([255, 255, 255]);
    blendStamp(target, { width: 3, height: 2 }, block(1, 1, [9, 9, 9]), {
      x: 40,
      y: -40,
      opacity: 1,
    });
  });

  it('reads colors', () => {
    expect(parseHex('#ff8000')).toEqual([255, 128, 0]);
    expect(parseHex('nonsense')).toEqual([255, 255, 255]);
  });

  it('previews one frame as composed, on the background', () => {
    const gif = readEditableGif(fixture());
    const third = previewFrame(gif, 2, '#000000');
    expect(pixel(third, 4, 0, 0)).toEqual(BLUE);
    expect(pixel(third, 4, 1, 1)).toEqual(BLACK);
    expect(pixel(previewFrame(gif, 99, '#000000'), 4, 3, 2)).toEqual(BLACK);
  });
});

describe('names and the sample', () => {
  it('names the download after the original', () => {
    expect(outputName('party.gif')).toBe('party-text.gif');
    expect(outputName('')).toBe('animation-text.gif');
    expect(outputName('my.party.GIF')).toBe('my.party-text.gif');
  });

  it('summarises the text for the preview’s description', () => {
    expect(textSummary('  First line\nsecond')).toBe('First line');
    expect(textSummary('🎉'.repeat(70))).toBe(`${'🎉'.repeat(59)}…`);
    // Cut between user-perceived characters, never inside an emoji sequence or an accent.
    const family = '👩‍👩‍👧‍👦';
    expect(textSummary(`${'a'.repeat(58)}${family}bbb`)).toBe(`${'a'.repeat(58)}${family}…`);
    expect(textSummary('e\u0301'.repeat(70))).toBe(`${'e\u0301'.repeat(59)}…`);
  });

  it('makes a small looping sample GIF', async () => {
    const gif = readGif(await makeSampleGif());
    expect(gif.frames).toHaveLength(12);
    expect(gif.frames.every((f) => f.delayMs === 80)).toBe(true);
    expect(gif.plays).toBe(0);
    expect([gif.width, gif.height]).toEqual([200, 120]);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Review: GIFs written by hand, field by field, with answers worked out from the format.        */
/* -------------------------------------------------------------------------------------------- */

type HandFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Indices in display order; written in interlaced order when `interlaced`. */
  pixels: number[];
  delayCs?: number;
  disposal?: number;
  transparent?: number;
  /** A local colour table of 4 entries. */
  local?: number[][];
  interlaced?: boolean;
  /** Overrides the LZW minimum code size byte (for hostile files). */
  codeSize?: number;
  /** Raw image data sub-block payload instead of the LZW of `pixels`. */
  raw?: number[];
};

type HandGif = {
  version?: '87a' | '89a';
  w: number;
  h: number;
  /** A global colour table of 4 entries, or none. */
  global?: number[][];
  loop?: number | null;
  frames: HandFrame[];
};

const le16 = (value: number) => [value & 0xff, value >>> 8];

/**
 * Literal-only LZW: a clear code, then at most `2^m - 3` literals before the next clear, so the
 * table never grows past the starting code width of m + 1 bits.
 */
function literalLzw(pixels: number[], m: number): number[] {
  const clear = 1 << m;
  const width = m + 1;
  const run = Math.max(1, clear - 3);
  const codes: number[] = [];
  pixels.forEach((value, i) => {
    if (i % run === 0) codes.push(clear);
    codes.push(value);
  });
  codes.push(clear + 1);
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const code of codes) {
    acc |= code << bits;
    bits += width;
    while (bits >= 8) {
      out.push(acc & 0xff);
      acc >>>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(acc & 0xff);
  return out;
}

function interlaceOrder(pixels: number[], w: number, h: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ] as const) {
    for (let r = start; r < h; r += step) rows.push(r);
  }
  return rows.flatMap((r) => pixels.slice(r * w, r * w + w));
}

function handGif(spec: HandGif): Uint8Array {
  const out: number[] = [...new TextEncoder().encode(`GIF${spec.version ?? '89a'}`)];
  out.push(...le16(spec.w), ...le16(spec.h), spec.global ? 0x81 : 0x00, 0, 0);
  if (spec.global) for (const rgb of spec.global) out.push(...rgb);
  if (spec.loop !== undefined && spec.loop !== null) {
    out.push(
      0x21,
      0xff,
      11,
      ...new TextEncoder().encode('NETSCAPE2.0'),
      3,
      1,
      ...le16(spec.loop),
      0,
    );
  }
  for (const f of spec.frames) {
    if (spec.version !== '87a') {
      const packed = ((f.disposal ?? 0) << 2) | (f.transparent === undefined ? 0 : 1);
      out.push(0x21, 0xf9, 4, packed, ...le16(f.delayCs ?? 0), f.transparent ?? 0, 0);
    }
    const packed = (f.local ? 0x81 : 0) | (f.interlaced ? 0x40 : 0);
    out.push(0x2c, ...le16(f.x), ...le16(f.y), ...le16(f.w), ...le16(f.h), packed);
    if (f.local) for (const rgb of f.local) out.push(...rgb);
    out.push(f.codeSize ?? 2);
    const ordered = f.interlaced ? interlaceOrder(f.pixels, f.w, f.h) : f.pixels;
    const data = f.raw ?? literalLzw(ordered, 2);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
  }
  out.push(0x3b);
  return new Uint8Array(out);
}

const RED_ = [200, 0, 0];
const GREEN_ = [0, 160, 0];
const BLUE_ = [0, 0, 200];
const YELLOW_ = [255, 255, 0];
const ORANGE_ = [250, 128, 0];
const MAGENTA_ = [255, 0, 255];
const WHITE_ = [255, 255, 255];

/**
 * 8 × 6, five frames using every disposal, a local table, a transparent index and interlacing,
 * with delays of 0, 1, 2, 10 and 65535 hundredths.
 */
function disposalGif(loop: number | null): Uint8Array {
  const fill = (n: number, v: number) => new Array<number>(n).fill(v);
  // Interlaced 3 × 5: rows blue, green, blue with a see-through middle, green, blue.
  const f2 = [2, 2, 2, 1, 1, 1, 2, 3, 2, 1, 1, 1, 2, 2, 2];
  const f4 = fill(48, 3);
  f4[47] = 1;
  return handGif({
    w: 8,
    h: 6,
    global: [RED_, GREEN_, BLUE_, YELLOW_],
    loop,
    frames: [
      { x: 0, y: 0, w: 8, h: 6, pixels: fill(48, 0), disposal: 1, delayCs: 0 },
      {
        x: 1,
        y: 1,
        w: 3,
        h: 2,
        pixels: fill(6, 1),
        local: [[10, 20, 30], ORANGE_, [0, 0, 0], [0, 0, 0]],
        disposal: 2,
        delayCs: 1,
      },
      {
        x: 4,
        y: 1,
        w: 3,
        h: 5,
        pixels: f2,
        transparent: 3,
        interlaced: true,
        disposal: 3,
        delayCs: 2,
      },
      { x: 0, y: 0, w: 1, h: 1, pixels: [3], disposal: 0, delayCs: 10 },
      { x: 0, y: 0, w: 8, h: 6, pixels: f4, transparent: 3, disposal: 1, delayCs: 65535 },
    ],
  });
}

/** What a viewer shows for each frame of `disposalGif`, worked out by hand, on `hole`. */
function expectedScreens(hole: number[]): number[][][] {
  const base = () => Array.from({ length: 48 }, () => RED_);
  const at = (screen: number[][], x: number, y: number, rgb: number[]) => {
    screen[y * 8 + x] = rgb;
  };
  const s0 = base();
  const s1 = base();
  for (let y = 1; y <= 2; y += 1) for (let x = 1; x <= 3; x += 1) at(s1, x, y, ORANGE_);
  // Disposal 2 clears frame 2's area to see-through, which shows the fill.
  const cleared = base();
  for (let y = 1; y <= 2; y += 1) for (let x = 1; x <= 3; x += 1) at(cleared, x, y, hole);
  const s2 = cleared.slice();
  const rows = [BLUE_, GREEN_, BLUE_, GREEN_, BLUE_];
  rows.forEach((rgb, r) => {
    for (let c = 0; c < 3; c += 1) at(s2, 4 + c, 1 + r, rgb);
  });
  at(s2, 5, 3, RED_); // the see-through index shows what was under it
  // Disposal 3 puts back what was there before frame 3.
  const s3 = cleared.slice();
  at(s3, 0, 0, YELLOW_);
  const s4 = s3.slice();
  at(s4, 7, 5, GREEN_);
  return [s0, s1, s2, s3, s4];
}

function screenOf(rgba: Uint8ClampedArray): number[][] {
  return Array.from({ length: rgba.length / 4 }, (_, p) => [
    rgba[p * 4] ?? -1,
    rgba[p * 4 + 1] ?? -1,
    rgba[p * 4 + 2] ?? -1,
  ]);
}

function worstDifference(actual: number[][], expected: number[][]): number {
  let worst = 0;
  actual.forEach((rgb, p) => {
    rgb.forEach((v, c) => {
      worst = Math.max(worst, Math.abs(v - (expected[p]?.[c] ?? -999)));
    });
  });
  return worst;
}

describe('review: hand-made GIFs', () => {
  it('composes every disposal, local table, transparency and interlacing as a viewer does', async () => {
    const stamp = block(1, 1, MAGENTA_);
    const result = await addTextToGif(
      disposalGif(0),
      settings({ range: { from: 1, to: 2 }, rest: { x: 7, y: 0 }, background: '#000080' }),
      stamp,
    );
    const { gif, frames } = decodeAll(result.bytes);
    expect([gif.width, gif.height]).toEqual([8, 6]);
    expect(frames).toHaveLength(5);
    const expected = expectedScreens([0, 0, 128]);
    // The text sits on frames 2 and 3 only (0-based 1 and 2).
    const s1 = expected[1] ?? [];
    const s2 = expected[2] ?? [];
    s1[7] = MAGENTA_;
    s2[7] = MAGENTA_;
    frames.forEach((frame, n) => {
      expect(worstDifference(screenOf(frame.rgba), expected[n] ?? [])).toBeLessThanOrEqual(4);
    });
    expect(result.report.hadTransparency).toBe(true);
  });

  it('keeps delays of 0, 1, 2, 10 and 65535 hundredths as browsers show them', async () => {
    const result = await addTextToGif(
      disposalGif(0),
      settings({ range: { from: 0, to: 4 } }),
      block(1, 1, MAGENTA_),
    );
    const { gif } = decodeAll(result.bytes);
    // 0 and 10 ms are shown for 100 ms; 20 ms and up are shown as written.
    expect(gif.frames.map((f) => f.delayMs)).toEqual([100, 100, 20, 100, 655_350]);
    expect(result.report.raisedDelays).toBe(2);
  });

  it.each([
    [0, 0],
    [1, 2],
    [5, 6],
    [null, 1],
  ] as const)('keeps a loop field of %s (plays %s)', async (loop, plays) => {
    const input = disposalGif(loop);
    expect(readGif(input).plays).toBe(plays);
    const result = await addTextToGif(
      input,
      settings({ range: { from: 0, to: 4 } }),
      block(1, 1, MAGENTA_),
    );
    const out = readGif(result.bytes);
    expect(out.plays).toBe(plays);
    expect(result.report.plays).toBe(plays);
    const hasLoopBlock = new TextDecoder('latin1').decode(result.bytes).includes('NETSCAPE2.0');
    expect(hasLoopBlock).toBe(loop !== null);
    if (plays === 1) expect(s.keptTiming(out.plays)).toContain('plays once');
  });

  it('handles a 1 × 1 single-frame GIF87a with no delay and no loop block', async () => {
    const bytes = handGif({
      version: '87a',
      w: 1,
      h: 1,
      global: [[12, 34, 56], WHITE_, WHITE_, WHITE_],
      frames: [{ x: 0, y: 0, w: 1, h: 1, pixels: [0] }],
    });
    const plain = await addTextToGif(
      bytes,
      settings({ range: { from: 0, to: 0 } }),
      block(1, 1, MAGENTA_, 0),
    );
    const a = decodeAll(plain.bytes);
    expect(a.frames).toHaveLength(1);
    expect([a.gif.width, a.gif.height, a.gif.plays]).toEqual([1, 1, 1]);
    expect(a.gif.frames[0]?.delayMs).toBe(100);
    expect(
      near(pixel(a.frames[0]?.rgba ?? new Uint8ClampedArray(), 1, 0, 0), [12, 34, 56], 4),
    ).toBe(true);
    const texted = await addTextToGif(
      bytes,
      settings({ range: { from: 0, to: 0 } }),
      block(1, 1, MAGENTA_),
    );
    const b = decodeAll(texted.bytes);
    expect(near(pixel(b.frames[0]?.rgba ?? new Uint8ClampedArray(), 1, 0, 0), MAGENTA_, 4)).toBe(
      true,
    );
  });

  it('puts text on the first frame only, the last only, or a single middle frame', async () => {
    for (const [from, to] of [
      [1, 1],
      [5, 5],
      [3, 3],
    ] as const) {
      const range = resolveRange({ frames: 'range', from, to }, 5);
      expect(range).toEqual({ from: from - 1, to: to - 1 });
      const result = await addTextToGif(
        disposalGif(0),
        settings({ range, rest: { x: 7, y: 0 } }),
        block(1, 1, MAGENTA_),
      );
      const { frames } = decodeAll(result.bytes);
      frames.forEach((frame, n) => {
        const top = pixel(frame.rgba, 8, 7, 0);
        expect(near(top, n === from - 1 ? MAGENTA_ : RED_, 4)).toBe(true);
      });
    }
  });

  it('runs motion across the range only, as the help text says', () => {
    const delays = [100, 100, 100, 100, 100, 100];
    const scroll = planMotion(
      'scroll-left',
      { from: 2, to: 3 },
      delays,
      { x: 0, y: 0 },
      { width: 10, height: 4 },
      { width: 100, height: 50 },
    );
    expect(scroll.map((p) => p === null)).toEqual([true, true, false, false, true, true]);
    // Two steps across 110 px, sampled at a quarter and three quarters.
    expect(scroll[2]?.x).toBe(Math.round(100 - 0.25 * 110));
    expect(scroll[3]?.x).toBe(Math.round(100 - 0.75 * 110));
    const fade = planMotion(
      'fade-in',
      { from: 1, to: 4 },
      delays,
      { x: 0, y: 0 },
      { width: 10, height: 4 },
      { width: 100, height: 50 },
    );
    expect(fade.map((p) => p?.opacity ?? null)).toEqual([null, 0.5, 1, 1, 1, null]);
  });

  it('refuses hostile files in words, before any picture is allocated', async () => {
    const tiny = { x: 0, y: 0, w: 1, h: 1, pixels: [0] };
    const run = (bytes: Uint8Array) =>
      addTextToGif(bytes, settings({ range: { from: 0, to: 0 } }), block(1, 1, MAGENTA_));
    const refusals: Uint8Array[] = [
      new TextEncoder().encode('GIF89a\u0001\u0002garbage that is not a screen'),
      // A logical screen of 65535 × 65535 with one tiny frame.
      handGif({ w: 65535, h: 65535, global: [RED_, RED_, RED_, RED_], frames: [tiny] }),
      // A minimum code size of 0 and of 12.
      handGif({
        w: 1,
        h: 1,
        global: [RED_, RED_, RED_, RED_],
        frames: [{ ...tiny, codeSize: 0, raw: [0] }],
      }),
      handGif({
        w: 1,
        h: 1,
        global: [RED_, RED_, RED_, RED_],
        frames: [{ ...tiny, codeSize: 12, raw: [0, 0] }],
      }),
      // A PNG, an APNG-style chunk list, a WebP and plain text renamed .gif.
      new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 8, 0x61, 0x63, 0x54, 0x4c,
      ]),
      new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '),
      new TextEncoder().encode('not a gif'),
      new Uint8Array(),
    ];
    for (const bytes of refusals) {
      const started = Date.now();
      await expect(run(bytes)).rejects.toBeInstanceOf(ToolError);
      expect(Date.now() - started).toBeLessThan(2000);
    }
  });

  it('survives an LZW stream with no end code, a frame off the screen and a file cut short', async () => {
    const run = (bytes: Uint8Array, to = 0) =>
      addTextToGif(bytes, settings({ range: { from: 0, to } }), block(1, 1, MAGENTA_));
    // 600 bytes of literals and no end-of-information code for a 2 × 2 frame.
    const endless = handGif({
      w: 2,
      h: 2,
      global: [RED_, GREEN_, BLUE_, YELLOW_],
      frames: [
        {
          x: 0,
          y: 0,
          w: 2,
          h: 2,
          pixels: [],
          raw: literalLzw(new Array<number>(1600).fill(1), 2).slice(0, 600),
        },
      ],
    });
    const a = await run(endless);
    expect(a.report.frames).toBe(1);
    expect(
      near(
        pixel(decodeAll(a.bytes).frames[0]?.rgba ?? new Uint8ClampedArray(), 2, 1, 1),
        GREEN_,
        4,
      ),
    ).toBe(true);
    // A second frame placed far outside the 2 × 2 screen.
    const outside = handGif({
      w: 2,
      h: 2,
      global: [RED_, GREEN_, BLUE_, YELLOW_],
      loop: 0,
      frames: [
        { x: 0, y: 0, w: 2, h: 2, pixels: [0, 0, 0, 0], delayCs: 5 },
        { x: 100, y: 100, w: 2, h: 2, pixels: [2, 2, 2, 2], delayCs: 5 },
      ],
    });
    const b = await run(outside, 1);
    const decoded = decodeAll(b.bytes);
    expect([decoded.gif.width, decoded.gif.height, decoded.frames.length]).toEqual([2, 2, 2]);
    expect(near(pixel(decoded.frames[1]?.rgba ?? new Uint8ClampedArray(), 2, 1, 1), RED_, 4)).toBe(
      true,
    );
    // Cut short in the third frame's data.
    const whole = disposalGif(0);
    const cut = await run(whole.slice(0, whole.length - 60), 1);
    expect(cut.report.truncated).toBe(true);
    expect(cut.report.frames).toBeGreaterThanOrEqual(2);
  });

  it('takes exactly 1,000 frames and refuses 1,001', async () => {
    const frames = (n: number) =>
      Array.from({ length: n }, () => ({ x: 0, y: 0, w: 1, h: 1, pixels: [n % 2], delayCs: 4 }));
    const make = (n: number) =>
      handGif({ w: 1, h: 1, global: [RED_, GREEN_, RED_, RED_], loop: 0, frames: frames(n) });
    const ok = await addTextToGif(
      make(1000),
      settings({ range: { from: 0, to: 999 } }),
      block(1, 1, MAGENTA_),
    );
    expect(readGif(ok.bytes).frames).toHaveLength(1000);
    await expectToolError(() => readEditableGif(make(1001)), s.tooManyFrames(1000));
  });

  it('counts the memory budget as frames × screen area, as the FAQ example says', () => {
    const gif = (frames: number, width: number, height: number) => ({
      width,
      height,
      capped: false,
      frames: new Array(frames).fill(null) as never[],
    });
    expect(() => checkBudget(gif(300, 400, 250))).not.toThrow();
    expect(() => checkBudget(gif(301, 400, 250))).toThrow(ToolError);
    expect(() => checkBudget(gif(3, 4000, 2500))).not.toThrow();
    expect(() => checkBudget(gif(4, 4000, 2500))).toThrow(ToolError);
  });

  it('measures how far untouched pixels drift when colours are chosen again', async () => {
    // A 64 × 64 gradient of 4,096 colours on two frames: far more than one palette holds.
    const w = 64;
    const frames = [0, 1].map((n) => {
      const rgba = new Uint8ClampedArray(w * w * 4);
      for (let y = 0; y < w; y += 1) {
        for (let x = 0; x < w; x += 1) {
          rgba.set([x * 4, y * 4, (x + y + n * 30) * 2, 255], (y * w + x) * 4);
        }
      }
      return rgba;
    });
    const { encodeGif } = await import('@/engines/gif-encode');
    const input = await encodeGif(
      frames.map((rgba) => ({ rgba, delayMs: 50 })),
      { width: w, height: w, colors: 256, dither: 'none', palette: 'per-frame', plays: 0 },
    );
    const before = decodeAll(input).frames.map((f) => f.rgba);
    const result = await addTextToGif(
      input,
      settings({ range: { from: 0, to: 1 } }),
      block(1, 1, MAGENTA_, 0),
    );
    const after = decodeAll(result.bytes).frames.map((f) => f.rgba);
    let worst = 0;
    let total = 0;
    let count = 0;
    before.forEach((rgba, n) => {
      for (let i = 0; i < rgba.length; i += 4) {
        for (let c = 0; c < 3; c += 1) {
          const d = Math.abs((rgba[i + c] ?? 0) - (after[n]?.[i + c] ?? 0));
          worst = Math.max(worst, d);
          total += d;
          count += 1;
        }
      }
    });
    // Measured at review: worst 11 levels, mean 3.8, on a 4,096-colour gradient.
    expect(worst).toBeLessThan(24);
    expect(total / count).toBeLessThan(8);
  });
});

describe('text placed outside the picture', () => {
  const picture = { width: 400, height: 250 };
  const plan = { pad: 10, blockWidth: 60, blockHeight: 30, outlineWidth: 4 };
  const layer = { width: 80, height: 50 };
  const delays = [100, 100, 100, 100];
  const all = { from: 0, to: 3 };
  const place = (motion: Parameters<typeof planMotion>[0], rest: { x: number; y: number }) =>
    planMotion(motion, all, delays, rest, layer, picture);

  it('says no frame would show text nudged wholly off the picture', () => {
    // Middle left, nudged left by half the width: the block ends left of the picture.
    const offLeft = { x: -200, y: 100 };
    expect(textShows(place('none', offLeft), plan, picture)).toBe(false);
    expect(textShows(place('fade-in', offLeft), plan, picture)).toBe(false);
    expect(textShows(place('none', { x: 100, y: 260 }), plan, picture)).toBe(false);
    expect(textShows(place('slide-up', { x: 100, y: 260 }), plan, picture)).toBe(false);
  });

  it('counts text that crosses the picture on some frame, or only its outline does', () => {
    expect(textShows(place('none', { x: 100, y: 100 }), plan, picture)).toBe(true);
    // Scrolling crosses the whole width whatever the nudge across.
    expect(textShows(place('scroll-left', { x: -200, y: 100 }), plan, picture)).toBe(true);
    // Sliding in from the left to a place off the right edge crosses the picture on the way.
    expect(textShows(place('slide-left', { x: 450, y: 100 }), plan, picture)).toBe(true);
    // Only the outline reaches the first column.
    expect(textShows(place('none', { x: -72, y: 100 }), plan, picture)).toBe(true);
    expect(textShows([null, null], plan, picture)).toBe(false);
  });
});
