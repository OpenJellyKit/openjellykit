import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { checkMemory, frameDelays, gifOptions, MAX_TOTAL_PIXELS, outputSize } from './logic';
import { fields } from './options';

describe('outputSize', () => {
  it('keeps the first image’s shape with its longest side at the limit', () => {
    expect(outputSize({ width: 1920, height: 1080 }, 480)).toEqual({ width: 480, height: 270 });
    expect(outputSize({ width: 1080, height: 1920 }, 480)).toEqual({ width: 270, height: 480 });
  });
  it('never enlarges a small image', () => {
    expect(outputSize({ width: 64, height: 32 }, 480)).toEqual({ width: 64, height: 32 });
  });
  it('never makes a side of zero', () => {
    expect(outputSize({ width: 5000, height: 1 }, 16)).toEqual({ width: 16, height: 1 });
  });
});

describe('frameDelays', () => {
  it('uses the fallback for every frame when the list is empty', () => {
    expect(frameDelays('', 3, 500)).toEqual([500, 500, 500]);
    expect(frameDelays('   ', 2, 100)).toEqual([100, 100]);
  });
  it('takes listed delays in order, then the fallback', () => {
    expect(frameDelays('1000, 200', 4, 500)).toEqual([1000, 200, 500, 500]);
    expect(frameDelays('1000;200 300\n40', 4, 500)).toEqual([1000, 200, 300, 40]);
  });
  it('ignores extra numbers and rounds fractions', () => {
    expect(frameDelays('100, 200, 300', 2, 500)).toEqual([100, 200]);
    expect(frameDelays('100.6', 1, 500)).toEqual([101]);
  });
  it('names an entry that is not a delay in range', () => {
    expect(() => frameDelays('100, abc', 2, 500)).toThrow(
      '“abc” in the frame times is not a number of milliseconds.',
    );
    expect(() => frameDelays('10', 1, 500)).toThrow('“10”');
    expect(() => frameDelays('-100', 1, 500)).toThrow('“-100”');
    expect(() => frameDelays('1e3', 1, 500)).toThrow('“1e3”');
    expect(() => frameDelays('٣٠٠', 1, 500)).toThrow('“٣٠٠”');
  });
  it('says a number out of range is out of range, not that it is not a number', () => {
    expect(() => frameDelays('10', 1, 500)).toThrow(
      '“10” in the frame times is outside 20 to 655,350 milliseconds.',
    );
    expect(() => frameDelays('700000', 1, 500)).toThrow('outside 20 to 655,350');
  });
  it('is not tripped by a huge list', () => {
    const list = Array.from({ length: 100_000 }, () => '50').join(',');
    expect(frameDelays(list, 3, 500)).toEqual([50, 50, 50]);
  });
});

describe('checkMemory', () => {
  it('allows up to the pixel budget and refuses more', () => {
    expect(() => checkMemory(1, { width: MAX_TOTAL_PIXELS, height: 1 })).not.toThrow();
    expect(() => checkMemory(300, { width: 1024, height: 1024 })).toThrow(
      '300 frames at 1024 × 1024 pixels are too much to hold in memory.',
    );
  });
});

describe('gifOptions', () => {
  it('passes the choices to the encoder', () => {
    const options = { ...defaultValues(fields), colors: '16' as const, plays: 3 };
    expect(gifOptions(options, { width: 10, height: 20 })).toEqual({
      width: 10,
      height: 20,
      colors: 16,
      dither: 'floyd-steinberg',
      palette: 'per-frame',
      plays: 3,
    });
  });
});
