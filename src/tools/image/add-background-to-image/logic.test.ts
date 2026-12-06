import { describe, expect, it } from 'vitest';
import meta from './meta';
import { fields } from './options';
import {
  countTransparent,
  featherAlpha,
  featherSigma,
  gradientGeometry,
  placePhoto,
  planBackground,
} from './logic';

const IPHONE = 4096 * 4096;
const DESKTOP = 100_000_000;

/** RGBA pixels of one colour with the given alpha per pixel. */
function rgba(alphas: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(alphas.length * 4);
  alphas.forEach((alpha, index) => {
    data.set([10, 20, 30, alpha], index * 4);
  });
  return data;
}

describe('planBackground', () => {
  it('centres the picture on a canvas of its own size with no padding', () => {
    expect(planBackground({ width: 400, height: 300 }, { padding: 0 }, DESKTOP)).toEqual({
      width: 400,
      height: 300,
      scale: 1,
      picture: { x: 0, y: 0, width: 400, height: 300 },
    });
  });

  it('adds padding as a share of the shorter side on every edge', () => {
    const plan = planBackground({ width: 400, height: 300 }, { padding: 10 }, DESKTOP);
    expect(plan).toMatchObject({ width: 460, height: 360 });
    expect(plan.picture).toEqual({ x: 30, y: 30, width: 400, height: 300 });
  });

  it('scales the whole result down to the canvas limit, keeping the proportions', () => {
    const plan = planBackground({ width: 8000, height: 6000 }, { padding: 0 }, IPHONE);
    expect(plan.scale).toBeLessThan(1);
    expect(plan.width * plan.height).toBeLessThanOrEqual(IPHONE);
    expect(plan.width / plan.height).toBeCloseTo(8000 / 6000, 2);
    expect(plan.picture.width).toBe(plan.width);
  });

  it('clamps nonsense padding', () => {
    expect(planBackground({ width: 100, height: 100 }, { padding: -5 }, DESKTOP).width).toBe(100);
    expect(
      planBackground({ width: 100, height: 100 }, { padding: Number.NaN }, DESKTOP).width,
    ).toBe(100);
    expect(planBackground({ width: 100, height: 100 }, { padding: 900 }, DESKTOP).width).toBe(200);
  });

  it('keeps a one-pixel picture drawable', () => {
    expect(planBackground({ width: 1, height: 1 }, { padding: 50 }, DESKTOP)).toMatchObject({
      width: 2,
      height: 2,
      picture: { width: 1, height: 1 },
    });
  });
});

describe('gradientGeometry', () => {
  const size = { width: 300, height: 400 };
  it('runs top to bottom by default', () => {
    expect(gradientGeometry(size, 'down')).toEqual({
      kind: 'linear',
      x0: 0,
      y0: 0,
      x1: 0,
      y1: 400,
    });
  });
  it('runs along each named direction', () => {
    expect(gradientGeometry(size, 'right')).toEqual({
      kind: 'linear',
      x0: 0,
      y0: 0,
      x1: 300,
      y1: 0,
    });
    expect(gradientGeometry(size, 'down-right')).toMatchObject({ x0: 0, y0: 0, x1: 300, y1: 400 });
    expect(gradientGeometry(size, 'up-right')).toMatchObject({ x0: 0, y0: 400, x1: 300, y1: 0 });
  });
  it('reaches the corners from the centre when radial', () => {
    expect(gradientGeometry(size, 'radial')).toEqual({
      kind: 'radial',
      cx: 150,
      cy: 200,
      radius: 250,
    });
  });
});

describe('placePhoto', () => {
  it('covers the canvas, trimming the overflow evenly', () => {
    expect(placePhoto({ width: 200, height: 100 }, { width: 100, height: 100 }, 'cover')).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 100,
    });
  });
  it('contains the whole photo, centred', () => {
    expect(placePhoto({ width: 200, height: 100 }, { width: 100, height: 100 }, 'contain')).toEqual(
      { x: 0, y: 25, width: 100, height: 50 },
    );
  });
  it('enlarges a small photo to fill', () => {
    expect(placePhoto({ width: 10, height: 10 }, { width: 100, height: 50 }, 'cover')).toEqual({
      x: 0,
      y: -25,
      width: 100,
      height: 100,
    });
  });
});

describe('featherSigma', () => {
  it('is zero when off', () => {
    expect(featherSigma({ width: 4000, height: 3000 }, 'none')).toBe(0);
  });
  it('grows with the level and the picture', () => {
    const size = { width: 4000, height: 3000 };
    expect(featherSigma(size, 'light')).toBeCloseTo(6);
    expect(featherSigma(size, 'medium')).toBeCloseTo(15);
    expect(featherSigma(size, 'strong')).toBeCloseTo(36);
  });
  it('never falls below three quarters of a pixel on a small picture', () => {
    expect(featherSigma({ width: 50, height: 50 }, 'light')).toBe(0.75);
  });
  it('has a sigma for every level the control offers', () => {
    for (const option of fields.feather.options) {
      expect(Number.isFinite(featherSigma({ width: 500, height: 500 }, option.value))).toBe(true);
    }
  });
});

describe('countTransparent', () => {
  it('counts pixels below full opacity', () => {
    expect(countTransparent(rgba([255, 0, 128, 255, 254]))).toEqual({ transparent: 3, total: 5 });
  });
  it('finds none in an opaque picture', () => {
    expect(countTransparent(rgba(new Array(1000).fill(255)))).toEqual({
      transparent: 0,
      total: 1000,
    });
  });
  it('handles empty data', () => {
    expect(countTransparent(new Uint8ClampedArray(0))).toEqual({ transparent: 0, total: 0 });
  });
});

describe('featherAlpha', () => {
  /** A 21 × 1 strip: transparent on the left, opaque from column 10. */
  const strip = () => rgba(Array.from({ length: 21 }, (_, x) => (x < 10 ? 0 : 255)));
  const alphas = (data: Uint8ClampedArray) => Array.from(data.filter((_, i) => i % 4 === 3));

  it('does nothing when off', () => {
    const data = strip();
    expect(alphas(featherAlpha(data, 21, 1, 0))).toEqual(alphas(strip()));
  });

  it('fades the edge inwards and never spreads outwards', () => {
    const result = alphas(featherAlpha(strip(), 21, 1, 2));
    for (let x = 0; x < 10; x += 1) expect(result[x]).toBe(0);
    expect(result[10]).toBeGreaterThan(0);
    expect(result[10]).toBeLessThan(200);
    for (let x = 11; x < 21; x += 1) expect(result[x]!).toBeGreaterThanOrEqual(result[x - 1]!);
    expect(result[20]).toBe(255);
  });

  it('leaves colour channels alone', () => {
    const data = featherAlpha(strip(), 21, 1, 3);
    for (let x = 0; x < 21; x += 1)
      expect(Array.from(data.slice(x * 4, x * 4 + 3))).toEqual([10, 20, 30]);
  });

  it('keeps an opaque picture opaque', () => {
    const data = rgba(new Array(64).fill(255));
    expect(countTransparent(featherAlpha(data, 8, 8, 4)).transparent).toBe(0);
  });

  it('never raises the alpha of a half-transparent area', () => {
    const data = rgba(new Array(25).fill(100));
    expect(new Set(alphas(featherAlpha(data, 5, 5, 2)))).toEqual(new Set([100]));
  });

  it('ignores an empty picture', () => {
    expect(featherAlpha(new Uint8ClampedArray(0), 0, 0, 3).length).toBe(0);
  });
});

describe('feathering, as the page describes it', () => {
  /** Distance in from a straight cut edge at which alpha is back to 250 of 255. */
  function fadeWidth(sigma: number): { edge: number; width: number } {
    const columns = 600;
    const rows = 3;
    const cut = 200;
    const data = new Uint8ClampedArray(columns * rows * 4);
    for (let index = 0; index < columns * rows; index += 1) {
      data[index * 4 + 3] = index % columns < cut ? 0 : 255;
    }
    featherAlpha(data, columns, rows, sigma);
    const alpha = (x: number) => data[(columns + x) * 4 + 3]!;
    let x = cut;
    while (alpha(x) < 250) x += 1;
    return { edge: alpha(cut), width: x - cut };
  }

  it('fades the edge over the share of the shorter side the FAQ states', () => {
    const answer = meta.faq?.find((item) => /feathering/.test(item.q))?.a ?? '';
    const stated = /([\d.]+)%, ([\d.]+)% and ([\d.]+)%/.exec(answer)?.slice(1).map(Number);
    expect(stated).toHaveLength(3);
    (['light', 'medium', 'strong'] as const).forEach((level, index) => {
      // On a picture whose shorter side is 1,000 pixels, one pixel is 0.1%.
      const { edge, width } = fadeWidth(featherSigma({ width: 1000, height: 1000 }, level));
      expect(edge).toBeGreaterThan(110);
      expect(edge).toBeLessThan(160);
      const share = width / 10;
      expect(Math.abs(stated![index]! - share) / share).toBeLessThan(0.25);
    });
  });
});
