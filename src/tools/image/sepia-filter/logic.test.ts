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
  it('maps the intensity', () => {
    expect(effectOf({ amount: 40 })).toEqual({ kind: 'sepia', amount: 40 });
  });
});

describe('toning', () => {
  it('matches the CSS sepia matrix at full intensity', () => {
    // 0.393·100 + 0.769·150 + 0.189·200 = 192.4; 0.349·100 + 0.686·150 + 0.168·200 = 171.4;
    // 0.272·100 + 0.534·150 + 0.131·200 = 133.5 (rounds to even).
    expect(run(px([[100, 150, 200, 255]]), { amount: 100 })).toEqual([192, 171, 134, 255]);
    expect(run(px([[0, 0, 0, 7]]), { amount: 100 })).toEqual([0, 0, 0, 7]);
  });
  it('does nothing at 0% and blends in between', () => {
    expect(run(px([[100, 150, 200, 255]]), { amount: 0 })).toEqual([100, 150, 200, 255]);
    // Halfway between 100 and 192.4, 150 and 171.4, 200 and 133.5.
    expect(run(px([[100, 150, 200, 255]]), { amount: 50 })).toEqual([146, 161, 167, 255]);
  });
  it('handles an empty image', () => {
    expect(run(px([]), { amount: 100 })).toEqual([]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-sepia.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-sepia.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
