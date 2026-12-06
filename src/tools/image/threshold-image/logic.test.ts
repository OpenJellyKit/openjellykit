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

const base = { mode: 'manual', cutoff: 128, dither: 'none' } as const;

describe('effectOf', () => {
  it('maps every option', () => {
    expect(effectOf(base)).toEqual({ kind: 'threshold', cutoff: 128, auto: false, dither: 'none' });
    expect(effectOf({ ...base, mode: 'auto', dither: 'ordered' })).toEqual({
      kind: 'threshold',
      cutoff: 128,
      auto: true,
      dither: 'ordered',
    });
  });
});

describe('thresholding', () => {
  it('splits at the cutoff by brightness', () => {
    const p = px([
      [127, 127, 127, 255],
      [128, 128, 128, 255],
      [255, 0, 0, 77],
    ]);
    // Pure red has brightness 0.299 × 255 = 76.
    expect(run(p, base)).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 77]);
    expect(run(p, { ...base, cutoff: 76 })).toEqual([
      255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 77,
    ]);
  });
  it('finds a cutoff between ink and paper automatically', () => {
    const ink = [30, 30, 30, 255];
    const paper = [230, 230, 230, 255];
    const p = px([ink, paper, paper, paper, ink, paper]);
    expect(run(p, { ...base, mode: 'auto', cutoff: 0 })).toEqual(
      [ink, paper, paper, paper, ink, paper].flatMap((c) =>
        c === ink ? [0, 0, 0, 255] : [255, 255, 255, 255],
      ),
    );
  });
  it('dithers a mid-gray into a mix of black and white only', () => {
    const gray = { width: 16, height: 16, data: new Uint8ClampedArray(16 * 16 * 4).fill(128) };
    for (const dither of ['diffusion', 'ordered'] as const) {
      const out = Array.from(applyEffect(gray, effectOf({ ...base, dither })).data);
      const values = new Set(out.filter((_, i) => i % 4 !== 3));
      expect([...values].sort()).toEqual([0, 255]);
    }
  });
  it('handles an empty image and always saves PNG', () => {
    expect(run(px([]), { ...base, mode: 'auto' })).toEqual([]);
    expect(KEEP_FORMAT).toBe(false);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-black-white.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-black-white.png');
    expect(KEEP_FORMAT).toBe(false);
  });
});
