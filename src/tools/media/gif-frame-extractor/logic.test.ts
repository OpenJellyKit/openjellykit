import { describe, expect, it } from 'vitest';
import { encodeGif } from '@/engines/gif-encode';
import { readGif, type GifFile } from '@/engines/gif-decode';
import { defaultValues } from '@/lib/fields';
import {
  checkWork,
  csvName,
  folderName,
  frameName,
  MAX_WORK_PIXELS,
  pickRange,
  summarize,
  timingCsv,
} from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;

async function sampleGif(delays: number[], plays = 0, size = 4): Promise<GifFile> {
  const frames = delays.map((delayMs, f) => ({
    rgba: new Uint8Array(size * size * 4).map((_, i) => (i % 4 === 3 ? 255 : (f * 60) % 256)),
    delayMs,
  }));
  const bytes = await encodeGif(frames, {
    width: size,
    height: size,
    colors: 4,
    dither: 'none',
    palette: 'per-frame',
    plays,
  });
  return readGif(bytes);
}

describe('pickRange', () => {
  it('takes every frame by default', () => {
    expect(pickRange(defaults, 12)).toEqual({ from: 0, to: 11 });
  });

  it('takes a range, 1-based and inclusive, cut at the last frame', () => {
    expect(pickRange({ ...defaults, range: 'range', from: 3, to: 5 }, 12)).toEqual({
      from: 2,
      to: 4,
    });
    expect(pickRange({ ...defaults, range: 'range', from: 10, to: 5000 }, 12)).toEqual({
      from: 9,
      to: 11,
    });
    expect(pickRange({ ...defaults, range: 'range', from: 1, to: 1 }, 1)).toEqual({
      from: 0,
      to: 0,
    });
  });

  it('refuses a backwards range and a start past the end, in words', () => {
    expect(() => pickRange({ ...defaults, range: 'range', from: 5, to: 2 }, 12)).toThrow(
      'The range starts at frame 5 but ends at frame 2. The first frame must come first.',
    );
    expect(() => pickRange({ ...defaults, range: 'range', from: 13, to: 20 }, 12)).toThrow(
      'This GIF has 12 frames, so there is no frame 13 to start from.',
    );
  });
});

describe('summarize', () => {
  it('gives frames, length as browsers play it, and plays', async () => {
    expect(summarize(await sampleGif([100, 200, 300]))).toBe('3 frames, 0.6 s, loops forever');
    expect(summarize(await sampleGif([20], 1))).toBe('1 frame, 0.02 s, plays once');
    expect(summarize(await sampleGif([50, 50], 3))).toBe('2 frames, 0.1 s, plays 3 times');
  });

  it('says when a file is damaged or very long', async () => {
    const gif = await sampleGif([100, 100]);
    expect(summarize({ ...gif, truncated: true })).toBe(
      'Damaged near the end: 2 frames can be read',
    );
    expect(summarize({ ...gif, capped: true })).toBe('Very long: the first 2 frames are used');
  });
});

describe('names', () => {
  it('puts frames in a folder named after the GIF, numbered to sort, with their delay', () => {
    expect(frameName('cat.gif', 6, 40, 120)).toBe('cat/frame-007-120ms.png');
    expect(frameName('cat.gif', 0, 12_000, 0)).toBe('cat/frame-00001-0ms.png');
    expect(frameName('ünïcødé 🎞.GIF', 0, 2, 10)).toBe('ünïcødé 🎞/frame-001-10ms.png');
    expect(csvName('a.b.gif')).toBe('a.b/frames.csv');
  });

  it('never makes a name with an extra folder or an empty one', () => {
    expect(folderName('..\\evil.gif')).toBe('.._evil');
    expect(folderName('.gif')).toBe('.gif');
    expect(folderName('gif')).toBe('gif');
  });
});

describe('timingCsv', () => {
  it('lists each frame with its stored and shown delay, and a total', async () => {
    const gif = await sampleGif([100, 20, 40]);
    const csv = timingCsv(gif, { from: 0, to: 2 }).trim().split('\n');
    expect(csv[0]).toBe('frame,delay_ms,shown_ms,left,top,width,height,disposal,transparent');
    expect(csv[1]).toBe('1,100,100,0,0,4,4,0,no');
    expect(csv[2]?.startsWith('2,20,20,')).toBe(true);
    expect(csv.at(-1)).toBe('total,,160,,,,,,');
  });

  it('counts delays under 20 ms as the 100 ms browsers show', async () => {
    const gif = await sampleGif([100, 100]);
    const fast = { ...gif, frames: gif.frames.map((frame) => ({ ...frame, delayMs: 10 })) };
    const csv = timingCsv(fast, { from: 1, to: 1 }).trim().split('\n');
    expect(csv).toEqual([
      'frame,delay_ms,shown_ms,left,top,width,height,disposal,transparent',
      '2,10,100,0,0,4,4,0,no',
      'total,,100,,,,,,',
    ]);
  });
});

describe('checkWork', () => {
  it('refuses whole pictures past the pixel budget, counting the frames before the range', async () => {
    const gif = await sampleGif([100, 100]);
    const big = { ...gif, width: 4000, height: 4000 };
    const frames = Array.from({ length: 30 }, () => gif.frames[0]);
    const long = { ...big, frames: frames as GifFile['frames'] };
    expect(() => checkWork(long, { from: 0, to: 9 }, false)).not.toThrow();
    expect(() => checkWork(long, { from: 28, to: 29 }, false)).toThrow(
      '30 frames of 4,000 × 4,000 pixels are more than this tool can extract at once. Choose a shorter range.',
    );
    // Raw frames cost only their own pixels.
    expect(() => checkWork(long, { from: 28, to: 29 }, true)).not.toThrow();
    expect(MAX_WORK_PIXELS).toBeGreaterThan(100 * 1000 * 1000);
  });
});
