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
  it('maps the width', () => {
    expect(effectOf({ radius: 25 })).toEqual({ kind: 'sketch', radius: 25 });
  });
});

describe('sketching', () => {
  it('turns flat areas, light or dark, into white paper', () => {
    expect(
      run(
        px([
          [0, 0, 0, 255],
          [0, 0, 0, 255],
        ]),
        { radius: 3 },
      ),
    ).toEqual([255, 255, 255, 255, 255, 255, 255, 255]);
    expect(run(px([[200, 180, 20, 90]]), { radius: 3 })).toEqual([255, 255, 255, 90]);
  });
  it('draws gray lines at an edge and is gray only', () => {
    const p = px(
      Array.from({ length: 20 }, (_, x) => (x < 10 ? [30, 30, 30, 255] : [240, 240, 240, 255])),
    );
    const out = run(p, { radius: 3 });
    expect(out[9 * 4]).toBeLessThan(160);
    expect(out[0]).toBe(255);
    for (let i = 0; i < out.length; i += 4) {
      expect(out[i + 1]).toBe(out[i]);
      expect(out[i + 2]).toBe(out[i]);
    }
  });
  it('handles an empty image', () => {
    expect(run(px([]), { radius: 10 })).toEqual([]);
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.png', SUFFIX, 'png')).toBe('Été 🌅-sketch.png');
    expect(effectOutputName('   ', SUFFIX, 'png')).toBe('image-sketch.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});
