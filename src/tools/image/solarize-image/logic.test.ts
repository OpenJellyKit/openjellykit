import { describe, expect, it } from 'vitest';
import { applyEffect, effectOutputName, type Pixels } from '@/engines/pixel-effects';
import { effectOf, KEEP_FORMAT, SUFFIX } from './logic';
import type { Options } from './options';

/** One row of pixels from [r, g, b, a] colours. */
function px(colors: number[][]): Pixels {
  return {
    width: colors.length,
    height: colors.length ? 1 : 0,
    data: Uint8ClampedArray.from(colors.flat()),
  };
}
const run = (pixels: Pixels, options: Options) =>
  Array.from(applyEffect(pixels, effectOf(options)).data);

describe('effectOf', () => {
  it('maps the threshold', () => {
    expect(effectOf({ threshold: 200 })).toEqual({ kind: 'solarize', threshold: 200 });
  });
});

describe('solarizing', () => {
  it('inverts only values above the threshold, channel by channel', () => {
    expect(run(px([[255, 129, 128, 60]]), { threshold: 128 })).toEqual([0, 126, 128, 60]);
  });
  it('is no change at 255 and nearly a negative at 0', () => {
    expect(run(px([[10, 200, 255, 255]]), { threshold: 255 })).toEqual([10, 200, 255, 255]);
    expect(run(px([[0, 200, 255, 255]]), { threshold: 0 })).toEqual([0, 55, 0, 255]);
  });
  it('handles an empty image', () => {
    expect(run(px([]), { threshold: 128 })).toEqual([]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-solarized.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-solarized.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
