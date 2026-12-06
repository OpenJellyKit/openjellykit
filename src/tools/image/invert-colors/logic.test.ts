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
  it('maps the option', () => {
    expect(effectOf({ alpha: false })).toEqual({ kind: 'invert', alpha: false });
    expect(effectOf({ alpha: true })).toEqual({ kind: 'invert', alpha: true });
  });
});

describe('inverting', () => {
  it('gives known negatives and keeps alpha by default', () => {
    const p = px([
      [0, 0, 0, 255],
      [255, 255, 255, 128],
      [0, 0, 255, 0],
    ]);
    expect(run(p, { alpha: false })).toEqual([255, 255, 255, 255, 0, 0, 0, 128, 255, 255, 0, 0]);
    expect(run(p, { alpha: true })).toEqual([255, 255, 255, 0, 0, 0, 0, 127, 255, 255, 0, 255]);
  });
  it('handles an empty and a large image', () => {
    expect(run(px([]), { alpha: false })).toEqual([]);
    const big = {
      width: 3000,
      height: 2000,
      data: new Uint8ClampedArray(3000 * 2000 * 4).fill(10),
    };
    const out = applyEffect(big, effectOf({ alpha: false }));
    expect(Array.from(out.data.slice(-4))).toEqual([245, 245, 245, 10]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-inverted.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-inverted.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
