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
  it('maps the levels', () => {
    expect(effectOf({ levels: 3 })).toEqual({ kind: 'posterize', levels: 3 });
  });
});

describe('posterizing', () => {
  it('snaps to the known levels', () => {
    // 4 levels: 0, 85, 170, 255. 42 → 0, 43 → 85, 212 → 170, 213 → 255.
    expect(run(px([[42, 43, 212, 99]]), { levels: 4 })).toEqual([0, 85, 170, 99]);
    // 2 levels: 127 → 0, 128 → 255.
    expect(run(px([[127, 128, 255, 255]]), { levels: 2 })).toEqual([0, 255, 255, 255]);
  });
  it('leaves exact levels alone at the maximum', () => {
    // 16 levels are multiples of 17.
    expect(run(px([[17, 34, 255, 255]]), { levels: 16 })).toEqual([17, 34, 255, 255]);
  });
  it('handles an empty image and always saves PNG', () => {
    expect(run(px([]), { levels: 4 })).toEqual([]);
    expect(KEEP_FORMAT).toBe(false);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-posterized.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-posterized.png');
    expect(KEEP_FORMAT).toBe(false);
  });
});
