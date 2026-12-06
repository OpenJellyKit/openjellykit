import { describe, expect, it } from 'vitest';
import { lastFrameTime } from '@/engines/video-frames';
import { defaultValues } from '@/lib/fields';
import { estimateGifBytes, frameDelays, gifName, LARGE_BYTES, planGif } from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const hd = { duration: 60, width: 1920, height: 1080 };

describe('frameDelays', () => {
  it('keeps whole frames at rates that divide 100', () => {
    expect(frameDelays(3, 10)).toEqual([100, 100, 100]);
    expect(frameDelays(4, 25)).toEqual([40, 40, 40, 40]);
    expect(frameDelays(2, 5)).toEqual([200, 200]);
  });

  it('spreads the rounding so the total matches the clip at other rates', () => {
    const delays = frameDelays(15, 15);
    expect(delays.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(new Set(delays)).toEqual(new Set([60, 70]));
    const twelve = frameDelays(12, 12);
    expect(twelve.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(Math.min(...frameDelays(100, 25))).toBeGreaterThanOrEqual(20);
  });

  it('gives nothing for no frames', () => {
    expect(frameDelays(0, 10)).toEqual([]);
  });
});

describe('planGif', () => {
  it('plans the default: the first five seconds at 10 fps, 480 px wide', () => {
    const plan = planGif(defaults, hd);
    expect(plan.times).toHaveLength(50);
    expect(plan.times.slice(0, 3)).toEqual([0, 0.1, 0.2]);
    expect(plan.times.at(-1)).toBe(4.9);
    expect(plan.size).toEqual({ width: 480, height: 270 });
    expect(plan.encoder).toEqual({
      width: 480,
      height: 270,
      colors: 256,
      dither: 'floyd-steinberg',
      palette: 'per-frame',
      plays: 0,
    });
    expect(plan.delaysMs.reduce((a, b) => a + b, 0)).toBe(5000);
  });

  it('takes a middle part, and the end of the video for an end of 0', () => {
    const middle = planGif({ ...defaults, start: 10, end: 12, fps: '15' }, hd);
    expect(middle.times).toHaveLength(30);
    expect(middle.times[0]).toBe(10);
    const toEnd = planGif({ ...defaults, start: 58, end: 0 }, hd);
    expect(toEnd.end).toBe(lastFrameTime(60));
    expect(toEnd.times).toHaveLength(20);
  });

  it('cuts an end past the video to its last frame', () => {
    const plan = planGif({ ...defaults, start: 0, end: 30 }, { ...hd, duration: 1.5 });
    expect(plan.end).toBe(lastFrameTime(1.5));
    expect(plan.times).toHaveLength(15);
  });

  it('never enlarges a small video, and keeps a portrait one upright', () => {
    expect(
      planGif({ ...defaults, width: 1024 }, { duration: 3, width: 320, height: 240 }).size,
    ).toEqual({
      width: 320,
      height: 240,
    });
    expect(planGif(defaults, { duration: 3, width: 1080, height: 1920 }).size).toEqual({
      width: 480,
      height: 853,
    });
  });

  it('makes one frame for a very short part', () => {
    const plan = planGif({ ...defaults, start: 1, end: 1.01 }, hd);
    expect(plan.times).toEqual([1]);
    expect(plan.delaysMs).toEqual([100]);
  });

  it('refuses an empty part, in words', () => {
    expect(() => planGif({ ...defaults, start: 5, end: 3 }, hd)).toThrow(
      'The end of the part to use must come after its start.',
    );
  });

  it('refuses more frames than a GIF here can hold', () => {
    expect(() => planGif({ ...defaults, start: 0, end: 0, fps: '25', width: 64 }, hd)).toThrow(
      'That would take 1,499 frames; the most this tool takes at once is 1,000.',
    );
  });

  it('refuses more pixels than memory can hold', () => {
    expect(() => planGif({ ...defaults, end: 40, fps: '20', width: 1024 }, hd)).toThrow(
      '800 frames of 1,024 × 576 pixels are too much to hold in memory.',
    );
  });

  it('copies the play count, rounded and never negative', () => {
    expect(planGif({ ...defaults, plays: 3 }, hd).encoder.plays).toBe(3);
    expect(planGif({ ...defaults, plays: -2 }, hd).encoder.plays).toBe(0);
  });
});

describe('estimateGifBytes', () => {
  const size = { width: 480, height: 270 };

  it('grows with frames, colors and dithering, and shrinks with a shared palette', () => {
    const base = estimateGifBytes(50, size, 256, 'none', 'per-frame');
    expect(estimateGifBytes(100, size, 256, 'none', 'per-frame')).toBeGreaterThan(base);
    expect(estimateGifBytes(50, size, 16, 'none', 'per-frame')).toBeLessThan(base);
    expect(estimateGifBytes(50, size, 256, 'floyd-steinberg', 'per-frame')).toBeGreaterThan(base);
    expect(estimateGifBytes(50, size, 256, 'none', 'shared')).toBeLessThan(base);
  });

  it('puts five seconds of default settings in the megabytes, and warns about it', () => {
    const plan = planGif(defaults, hd);
    expect(plan.estimateBytes).toBeGreaterThan(1024 * 1024);
    expect(plan.large).toBe(plan.estimateBytes > LARGE_BYTES);
    expect(planGif({ ...defaults, end: 20 }, hd).large).toBe(true);
    expect(planGif({ ...defaults, end: 1, width: 160, colors: '16' }, hd).large).toBe(false);
  });
});

describe('gifName', () => {
  it('names the GIF after the video', () => {
    expect(gifName('clip.mp4')).toBe('clip.gif');
    expect(gifName('Été 2026 🎬.MOV')).toBe('Été 2026 🎬.gif');
    expect(gifName('noext')).toBe('noext.gif');
  });
});
