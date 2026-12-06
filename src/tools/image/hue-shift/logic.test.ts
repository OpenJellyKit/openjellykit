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
  it('maps the angle', () => {
    expect(effectOf({ degrees: -45 })).toEqual({ kind: 'hue', degrees: -45 });
  });
});

describe('shifting', () => {
  it('turns primaries and keeps grays and alpha', () => {
    const p = px([
      [255, 0, 0, 255],
      [0, 255, 0, 200],
      [90, 90, 90, 255],
    ]);
    expect(run(p, { degrees: 120 })).toEqual([0, 255, 0, 255, 0, 0, 255, 200, 90, 90, 90, 255]);
    expect(run(p, { degrees: -120 })).toEqual([0, 0, 255, 255, 255, 0, 0, 200, 90, 90, 90, 255]);
  });
  it('treats the end stops as the same turn', () => {
    const p = px([[200, 100, 50, 255]]);
    expect(run(p, { degrees: 180 })).toEqual(run(p, { degrees: -180 }));
    expect(run(p, { degrees: 180 })).toEqual([50, 150, 200, 255]);
  });
  it('handles an empty image', () => {
    expect(run(px([]), { degrees: 30 })).toEqual([]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-hue-shifted.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-hue-shifted.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
