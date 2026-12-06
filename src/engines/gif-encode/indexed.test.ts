import { describe, expect, it } from 'vitest';
import { composeGif, frameRgba, readGif } from '@/engines/gif-decode';
import { isAbortError, ToolError } from '@/lib/errors';
import {
  checkIndexedAnimation,
  checkIndexedImage,
  encodeIndexedAnimation,
  encodeIndexedGif,
  type IndexedAnimationOptions,
  type IndexedFrame,
  type IndexedImage,
} from './index';

/** Five colours a quantiser would nudge: neighbours that differ by one step in one channel. */
const PALETTE = [
  [0, 0, 0],
  [17, 34, 51],
  [17, 34, 52],
  [255, 128, 1],
  [255, 255, 255],
];
const ORDER = [0, 1, 2, 3, 4, 4, 3, 2, 1, 0];

function image(patch: Partial<IndexedImage> = {}): IndexedImage {
  return { width: 5, height: 2, indices: Uint8Array.from(ORDER), palette: PALETTE, ...patch };
}

async function firstFrame(source: IndexedImage) {
  const gif = readGif(await encodeIndexedGif(source));
  const frame = gif.frames[0];
  if (!frame) throw new Error('no frame');
  return { gif, frame, rgba: frameRgba(frame) };
}

describe('encodeIndexedGif', () => {
  it('keeps every palette colour exactly, read back by an independent decoder', async () => {
    const { gif, rgba } = await firstFrame(image());
    expect([gif.width, gif.height, gif.frames.length]).toEqual([5, 2, 1]);
    const pixels = Array.from({ length: 10 }, (_, p) => [...rgba.subarray(p * 4, p * 4 + 4)]);
    expect(pixels).toEqual(ORDER.map((index) => [...(PALETTE[index] ?? []), 255]));
  });

  it('makes the chosen entry see-through', async () => {
    const { frame, rgba } = await firstFrame(image({ transparentIndex: 4 }));
    expect(frame.transparentIndex).toBe(4);
    expect(rgba[4 * 4 + 3]).toBe(0);
    expect(rgba[3]).toBe(255);
  });

  it('writes a one-colour picture', async () => {
    const { rgba } = await firstFrame(
      image({ width: 1, height: 1, indices: Uint8Array.of(0), palette: [[9, 8, 7]] }),
    );
    expect([...rgba]).toEqual([9, 8, 7, 255]);
  });

  it('writes a full 256-colour palette', async () => {
    const palette = Array.from({ length: 256 }, (_, i) => [i, 255 - i, (i * 7) % 256]);
    const indices = Uint8Array.from({ length: 256 }, (_, i) => i);
    const { rgba } = await firstFrame({ width: 16, height: 16, indices, palette });
    expect([...rgba.subarray(200 * 4, 200 * 4 + 3)]).toEqual([200, 55, (200 * 7) % 256]);
  });

  it('writes a still picture with no loop block', async () => {
    const { gif } = await firstFrame(image());
    expect(gif.loopCount).toBeNull();
  });
});

describe('checkIndexedImage', () => {
  const refuse = (patch: Partial<IndexedImage>) => {
    try {
      checkIndexedImage(image(patch));
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      return (error as Error).message;
    }
    throw new Error('expected a refusal');
  };

  it('refuses what it cannot write, in words', () => {
    expect(refuse({ width: 0 })).toMatch(/Width and height/);
    expect(refuse({ width: 5000, indices: new Uint8Array(10_000) })).toMatch(/4096/);
    expect(refuse({ palette: [] })).toBe('A GIF palette holds from 1 to 256 colors.');
    expect(refuse({ palette: Array.from({ length: 257 }, () => [0, 0, 0]) })).toMatch(/256/);
    expect(refuse({ palette: [[0, 0, 256], ...PALETTE.slice(1)] })).toMatch(/0 to 255/);
    expect(refuse({ palette: [[0, 0], ...PALETTE.slice(1)] })).toMatch(/three whole numbers/);
    expect(refuse({ indices: Uint8Array.of(0) })).toMatch(/does not match/);
    expect(refuse({ indices: Uint8Array.from([0, 1, 2, 3, 9, 4, 3, 2, 1, 0]) })).toMatch(
      /palette does not have/,
    );
    expect(refuse({ transparentIndex: 5 })).toMatch(/palette does not have/);
  });
});

/* Animations: frames as rectangles with offsets, disposal and see-through entries. The pictures
 * expected below are worked out by hand from the GIF rules, one frame at a time. */

const R = [255, 0, 0, 255];
const G = [0, 255, 0, 255];
const B = [0, 0, 255, 255];
const _ = [0, 0, 0, 0];
const RGB = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [0, 0, 0],
];

function frame(patch: Partial<IndexedFrame> & Pick<IndexedFrame, 'width' | 'height'>) {
  return {
    indices: new Uint8Array(patch.width * patch.height),
    palette: RGB,
    delayMs: 100,
    ...patch,
  } satisfies IndexedFrame;
}

/** A 3 × 2 animation using every disposal method, offsets, transparency and four delays. */
const STORY: IndexedFrame[] = [
  frame({
    width: 3,
    height: 2,
    indices: Uint8Array.of(0, 1, 3, 2, 3, 0),
    transparentIndex: 3,
    dispose: 1,
  }),
  frame({
    width: 1,
    height: 1,
    left: 2,
    top: 0,
    indices: Uint8Array.of(2),
    dispose: 3,
    delayMs: 200,
  }),
  frame({
    width: 2,
    height: 1,
    left: 0,
    top: 1,
    indices: Uint8Array.of(1, 1),
    transparentIndex: 3,
    dispose: 2,
    delayMs: 50,
  }),
  frame({
    width: 1,
    height: 2,
    left: 1,
    top: 0,
    indices: Uint8Array.of(3, 2),
    transparentIndex: 3,
    dispose: 1,
    delayMs: 30,
  }),
];
const SHOWN = [
  [R, G, _, B, _, R],
  [R, G, B, B, _, R],
  [R, G, _, G, G, R],
  [R, G, _, _, B, R],
];

async function animate(frames: IndexedFrame[], options: IndexedAnimationOptions) {
  const gif = readGif(await encodeIndexedAnimation(frames, options));
  const pictures = [...composeGif(gif)].map((shown) =>
    Array.from({ length: gif.width * gif.height }, (_, p) => [
      ...shown.rgba.subarray(p * 4, p * 4 + 4),
    ]),
  );
  return { gif, pictures };
}

describe('encodeIndexedAnimation', () => {
  it('shows the same pictures at the same times, read back with the decoder', async () => {
    const { gif, pictures } = await animate(STORY, { width: 3, height: 2, plays: 3 });
    expect([gif.width, gif.height, gif.frames.length, gif.truncated]).toEqual([3, 2, 4, false]);
    expect(pictures).toEqual(SHOWN);
    expect(gif.frames.map((f) => f.delayMs)).toEqual([100, 200, 50, 30]);
    expect(gif.frames.map((f) => f.disposal)).toEqual([1, 3, 2, 1]);
    expect(gif.frames.map((f) => [f.left, f.top, f.width, f.height])).toEqual([
      [0, 0, 3, 2],
      [2, 0, 1, 1],
      [0, 1, 2, 1],
      [1, 0, 1, 2],
    ]);
    expect(gif.frames.map((f) => f.transparentIndex)).toEqual([3, null, 3, 3]);
    expect([gif.loopCount, gif.plays]).toEqual([2, 3]);
  });

  it('writes a palette the first frame shares once, and a different one with its frame', async () => {
    const other = [
      [1, 2, 3],
      [4, 5, 6],
    ];
    const frames = [
      frame({ width: 2, height: 1, indices: Uint8Array.of(0, 1) }),
      frame({ width: 2, height: 1, indices: Uint8Array.of(1, 0), palette: RGB.map((c) => [...c]) }),
      frame({ width: 2, height: 1, indices: Uint8Array.of(1, 1), palette: other }),
    ];
    const { gif, pictures } = await animate(frames, { plays: 0 });
    expect(gif.frames.map((f) => f.localPalette)).toEqual([false, false, true]);
    expect(pictures[2]).toEqual([
      [4, 5, 6, 255],
      [4, 5, 6, 255],
    ]);
    expect([gif.loopCount, gif.plays]).toEqual([0, 0]);
  });

  it('places a first frame smaller than the picture where it is told', async () => {
    const { gif, pictures } = await animate(
      [frame({ width: 1, height: 1, left: 1, top: 1, indices: Uint8Array.of(2) })],
      { width: 2, height: 2, plays: 1 },
    );
    expect([gif.width, gif.height, gif.loopCount]).toEqual([2, 2, null]);
    expect(pictures[0]).toEqual([_, _, _, B]);
  });

  it('clears a see-through frame by default and keeps an opaque one', async () => {
    const { gif } = await animate(
      [frame({ width: 1, height: 1, transparentIndex: 3 }), frame({ width: 1, height: 1 })],
      { plays: 0 },
    );
    expect(gif.frames.map((f) => f.disposal)).toEqual([2, 1]);
  });

  it('keeps a full palette, delays up to the format’s limit and wide pictures', async () => {
    const palette = Array.from({ length: 256 }, (_, i) => [i, i, 255 - i]);
    const indices = Uint8Array.from({ length: 4096 }, (_, i) => i % 256);
    const { gif, pictures } = await animate(
      [{ width: 4096, height: 1, indices, palette, delayMs: 655_350 }],
      { plays: 65_536 },
    );
    expect(gif.frames[0]?.delayMs).toBe(655_350);
    expect(gif.loopCount).toBe(65_535);
    expect(pictures[0]?.[300]).toEqual([44, 44, 211, 255]);
  });

  it('reports progress after each frame and stops when cancelled', async () => {
    const seen: number[] = [];
    await encodeIndexedAnimation(STORY, { plays: 0 }, { onProgress: (f) => seen.push(f) });
    expect(seen).toEqual([0.25, 0.5, 0.75, 1]);
    const controller = new AbortController();
    const run = encodeIndexedAnimation(
      STORY,
      { plays: 0 },
      { signal: controller.signal, onProgress: () => controller.abort() },
    );
    await expect(run).rejects.toSatisfy(isAbortError);
  });
});

describe('checkIndexedAnimation', () => {
  const refuse = (frames: IndexedFrame[], options: IndexedAnimationOptions = { plays: 0 }) => {
    try {
      checkIndexedAnimation(frames, options);
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      return (error as Error).message;
    }
    throw new Error('expected a refusal');
  };
  const one = frame({ width: 2, height: 2 });

  it('refuses what it cannot write, in words', () => {
    expect(refuse([])).toBe('An animated GIF needs at least one frame.');
    expect(refuse(Array.from({ length: 1001 }, () => one))).toMatch(/at most 1000 frames/);
    expect(refuse([one], { width: 4097, height: 2, plays: 0 })).toMatch(/1 to 4096/);
    expect(refuse([one], { plays: -1 })).toMatch(/Play count/);
    expect(refuse([one, { ...one, indices: new Uint8Array(3) }])).toBe(
      'Frame 2 does not match the width and height of the GIF.',
    );
    expect(refuse([one, { ...one, left: 1 }])).toBe('Frame 2 lies partly outside the picture.');
    expect(refuse([one, { ...one, top: -1 }])).toBe('Frame 2 lies partly outside the picture.');
    expect(refuse([one], { width: 1, height: 1, plays: 0 })).toMatch(/outside the picture/);
    expect(refuse([{ ...one, delayMs: 10 }])).toMatch(/20 to 655350 milliseconds/);
    expect(refuse([{ ...one, indices: Uint8Array.of(0, 0, 0, 4) }])).toMatch(
      /palette does not have/,
    );
    expect(refuse([{ ...one, transparentIndex: 4 }])).toMatch(/palette does not have/);
    expect(refuse([{ ...one, dispose: 4 as 0 }])).toMatch(/disposal method/);
    expect(refuse([{ ...one, palette: [] }])).toMatch(/1 to 256 colors/);
  });
});
