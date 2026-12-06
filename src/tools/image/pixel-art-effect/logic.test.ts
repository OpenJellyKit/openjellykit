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
  it('maps the block size and palette', () => {
    expect(effectOf({ block: 12, colors: '0' })).toEqual({
      kind: 'pixelate',
      block: 12,
      colors: 0,
    });
    expect(effectOf({ block: 2, colors: '64' })).toEqual({
      kind: 'pixelate',
      block: 2,
      colors: 64,
    });
  });
});

describe('pixelating', () => {
  it('fills each block with its average', () => {
    const p = px([
      [0, 0, 0, 255],
      [100, 50, 20, 255],
      [255, 255, 255, 255],
    ]);
    expect(run(p, { block: 2, colors: '0' })).toEqual([
      50, 25, 10, 255, 50, 25, 10, 255, 255, 255, 255, 255,
    ]);
  });
  it('limits the palette to the number asked for', () => {
    const colors = Array.from({ length: 64 }, (_, i) => [i * 4, 255 - i * 4, (i * 37) % 256, 255]);
    const out = run(px(colors), { block: 2, colors: '4' });
    const distinct = new Set<string>();
    for (let i = 0; i < out.length; i += 4) distinct.add(out.slice(i, i + 3).join());
    expect(distinct.size).toBeLessThanOrEqual(4);
    expect(distinct.size).toBeGreaterThan(1);
  });
  it('handles an empty image and always saves PNG', () => {
    expect(run(px([]), { block: 8, colors: '16' })).toEqual([]);
    expect(KEEP_FORMAT).toBe(false);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-pixel-art.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-pixel-art.png');
    expect(KEEP_FORMAT).toBe(false);
  });
});
