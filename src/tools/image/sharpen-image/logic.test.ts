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

const base = { amount: 100, radius: 1, threshold: 0 };
const edge = () =>
  px(Array.from({ length: 10 }, (_, x) => (x < 5 ? [80, 80, 80, 255] : [160, 160, 160, 255])));

describe('effectOf', () => {
  it('maps every option', () => {
    expect(effectOf({ amount: 250, radius: 3.5, threshold: 9 })).toEqual({
      kind: 'sharpen',
      amount: 250,
      radius: 3.5,
      threshold: 9,
    });
  });
});

describe('sharpening', () => {
  it('darkens the dark side and lightens the light side of an edge', () => {
    const out = run(edge(), base);
    expect(out[4 * 4]).toBeLessThan(80);
    expect(out[5 * 4]).toBeGreaterThan(160);
    expect(out[0]).toBe(80);
    expect(out[9 * 4]).toBe(160);
  });
  it('is stronger with a larger amount', () => {
    const soft = run(edge(), base);
    const strong = run(edge(), { ...base, amount: 300 });
    expect(strong[4 * 4]).toBeLessThan(soft[4 * 4] ?? 0);
  });
  it('leaves differences up to the threshold alone', () => {
    expect(run(edge(), { ...base, threshold: 64 })).toEqual(Array.from(edge().data));
    expect(run(edge(), { ...base, amount: 0 })).toEqual(Array.from(edge().data));
  });
  it('handles an empty image', () => {
    expect(run(px([]), base)).toEqual([]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-sharpened.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-sharpened.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
