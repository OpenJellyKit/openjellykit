import { describe, expect, it } from 'vitest';
import { lastFrameTime } from '@/engines/video-frames';
import { defaultValues } from '@/lib/fields';
import { FRAME_STEP, frameFileName, planFrames, previewSize, stepTime, zipFileName } from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const hd = { duration: 60, width: 1920, height: 1080 };
const roomy = 100_000_000;

describe('planFrames', () => {
  it('takes one full-size PNG frame at the chosen time by default', () => {
    const plan = planFrames({ ...defaults, time: 12.345 }, hd, roomy);
    expect(plan.times).toEqual([12.345]);
    expect(plan.size).toEqual({ width: 1920, height: 1080 });
    expect([plan.type, plan.extension]).toEqual(['image/png', 'png']);
  });

  it('keeps a single time inside the video', () => {
    expect(planFrames({ ...defaults, time: 999 }, hd, roomy).times).toEqual([lastFrameTime(60)]);
    expect(planFrames({ ...defaults, time: -1 }, hd, roomy).times).toEqual([0]);
  });

  it('takes a frame every N seconds over the chosen part', () => {
    const plan = planFrames({ ...defaults, mode: 'interval', every: 15 }, hd, roomy);
    expect(plan.times).toEqual([0, 15, 30, 45]);
    const part = planFrames(
      { ...defaults, mode: 'interval', every: 0.5, start: 10, end: 12 },
      hd,
      roomy,
    );
    expect(part.times).toEqual([10, 10.5, 11, 11.5, 12]);
  });

  it('spreads a number of frames over the part, ends included', () => {
    const plan = planFrames(
      { ...defaults, mode: 'count', count: 3, start: 10, end: 20 },
      hd,
      roomy,
    );
    expect(plan.times).toEqual([10, 15, 20]);
    const whole = planFrames({ ...defaults, mode: 'count', count: 2 }, hd, roomy);
    expect(whole.times[0]).toBe(0);
    expect(whole.times[1]).toBeCloseTo(lastFrameTime(60), 5);
  });

  it('scales and picks the format', () => {
    const half = planFrames({ ...defaults, scale: '0.5', format: 'jpeg', quality: 70 }, hd, roomy);
    expect(half.size).toEqual({ width: 960, height: 540 });
    expect([half.type, half.extension, half.quality]).toEqual(['image/jpeg', 'jpg', 70]);
    const webp = planFrames({ ...defaults, scale: '0.25', format: 'webp' }, hd, roomy);
    expect(webp.size).toEqual({ width: 480, height: 270 });
    expect(webp.extension).toBe('webp');
  });

  it('refuses too many frames, in words', () => {
    expect(() => planFrames({ ...defaults, mode: 'interval', every: 0.1 }, hd, roomy)).toThrow(
      'That would take 600 frames; the most this tool takes at once is 300.',
    );
  });

  it('refuses more full-size frames than memory holds, and accepts them smaller', () => {
    const fourK = { duration: 600, width: 3840, height: 2160 };
    expect(() => planFrames({ ...defaults, mode: 'count', count: 100 }, fourK, roomy)).toThrow(
      '100 frames of 3,840 × 2,160 pixels are too much to hold in memory.',
    );
    expect(() =>
      planFrames({ ...defaults, mode: 'count', count: 100, scale: '0.5' }, fourK, roomy),
    ).not.toThrow();
  });

  it('refuses a frame larger than this browser can draw', () => {
    expect(() =>
      planFrames(defaults, { duration: 5, width: 7680, height: 4320 }, 4096 * 4096),
    ).toThrow('A 7,680 × 4,320 pixel picture is more than this browser can draw.');
  });

  it('refuses an empty part', () => {
    expect(() =>
      planFrames({ ...defaults, mode: 'interval', start: 30, end: 10 }, hd, roomy),
    ).toThrow('The end of the part to use must come after its start.');
  });
});

describe('stepTime', () => {
  it('steps by frames and seconds, kept inside the video, to the millisecond', () => {
    expect(stepTime(1, FRAME_STEP, 60)).toBe(1.033);
    expect(stepTime(1, -1, 60)).toBe(0);
    expect(stepTime(0, -FRAME_STEP, 60)).toBe(0);
    expect(stepTime(59.99, 1, 60)).toBe(Math.round(lastFrameTime(60) * 1000) / 1000);
  });
});

describe('names', () => {
  it('names frames by video and time, so they sort', () => {
    expect(frameFileName('clip.mp4', 62.25, 'png')).toBe('clip-00h01m02.250s.png');
    expect(frameFileName('夏 🎥.webm', 0, 'jpg')).toBe('夏 🎥-00h00m00.000s.jpg');
    expect(zipFileName('clip.mp4')).toBe('clip-frames.zip');
    expect(zipFileName('')).toBe('video-frames.zip');
  });
});

describe('previewSize', () => {
  it('fits the preview to a width without enlarging', () => {
    expect(previewSize({ width: 1920, height: 1080 }, 960)).toEqual({ width: 960, height: 540 });
    expect(previewSize({ width: 640, height: 360 }, 960)).toEqual({ width: 640, height: 360 });
  });
});
