import { describe, expect, it } from 'vitest';
import { applyMatrix } from '@/engines/image-canvas';
import { backgroundFor, fileName, geometry, plan, totalAngle } from './logic';
import type { Options } from './options';

const base: Options = {
  turn: '0',
  straighten: 0,
  corners: 'crop',
  background: '#ffffff',
  flipH: false,
  flipV: false,
};

describe('totalAngle', () => {
  it('adds the quarter turn and the fine angle', () => {
    expect(totalAngle({ turn: '90', straighten: 0 })).toBe(90);
    expect(totalAngle({ turn: '90', straighten: -2.5 })).toBe(87.5);
    expect(totalAngle({ turn: '0', straighten: 0.1 + 0.2 })).toBe(0.3);
  });

  it('folds into (-180, 180]', () => {
    expect(totalAngle({ turn: '270', straighten: 0 })).toBe(-90);
    expect(totalAngle({ turn: '180', straighten: 0 })).toBe(180);
    expect(totalAngle({ turn: '180', straighten: 45 })).toBe(-135);
    expect(totalAngle({ turn: '0', straighten: Number.NaN })).toBe(0);
  });
});

describe('plan', () => {
  it('swaps sides on a quarter turn, whatever the corner mode', () => {
    for (const corners of ['crop', 'fill'] as const) {
      const out = plan({ width: 4000, height: 3000 }, { ...base, turn: '90', corners });
      expect([out.width, out.height]).toEqual([3000, 4000]);
    }
    const left = plan({ width: 4, height: 2 }, { ...base, turn: '270' });
    // 90° left: the top-left source pixel ends at the bottom-left.
    expect(applyMatrix(left.matrix, 0, 0)).toEqual([0, 4]);
  });

  it('crops a straightened photo to the largest corner-free rectangle with its proportions', () => {
    const out = plan({ width: 4000, height: 3000 }, { ...base, straighten: 3 });
    expect(out.width / out.height).toBeCloseTo(4 / 3, 2);
    // k = min(4/(4c+3s), 3/(4s+3c)) at 3°: about 0.936, so about 3744 × 2808.
    const c = Math.cos((3 * Math.PI) / 180);
    const sn = Math.sin((3 * Math.PI) / 180);
    const k = Math.min(4 / (4 * c + 3 * sn), 3 / (4 * sn + 3 * c));
    expect(out.width).toBe(Math.round(4000 * k));
    expect(k).toBeCloseTo(0.936, 3);
  });

  it('grows the canvas to hold every corner when filling', () => {
    const out = plan({ width: 100, height: 100 }, { ...base, straighten: 45, corners: 'fill' });
    expect(out.width).toBe(141);
    expect(out.height).toBe(141);
  });

  it('mirrors', () => {
    const h = plan({ width: 10, height: 6 }, { ...base, flipH: true });
    expect(applyMatrix(h.matrix, 0, 0)).toEqual([10, 0]);
    const v = plan({ width: 10, height: 6 }, { ...base, flipV: true });
    expect(applyMatrix(v.matrix, 0, 0)).toEqual([0, 6]);
  });

  it('maps every option into the geometry', () => {
    expect(geometry({ ...base, turn: '180', corners: 'fill', flipH: true })).toEqual({
      rotate: 180,
      crop: 'expand',
      flipH: true,
      flipV: false,
    });
  });

  it('copes with a one-pixel and a very wide source', () => {
    expect(plan({ width: 1, height: 1 }, { ...base, straighten: 30 })).toMatchObject({
      width: 1,
      height: 1,
    });
    const strip = plan({ width: 16_000, height: 10 }, { ...base, turn: '90' });
    expect([strip.width, strip.height]).toEqual([10, 16_000]);
  });
});

describe('backgroundFor', () => {
  it('fills only when straightening with Fill', () => {
    expect(backgroundFor({ ...base, straighten: 5, corners: 'fill', background: '#102030' })).toBe(
      '#102030',
    );
    expect(backgroundFor({ ...base, straighten: 5, corners: 'crop' })).toBeUndefined();
    expect(backgroundFor({ ...base, turn: '90', corners: 'fill' })).toBeUndefined();
  });
});

describe('fileName', () => {
  it('says what was done', () => {
    expect(fileName(base)).toBe('image');
    expect(fileName({ ...base, turn: '90' })).toBe('image-rotated-90');
    expect(fileName({ ...base, straighten: -2.5 })).toBe('image-rotated-minus-2.5');
    expect(fileName({ ...base, flipH: true, flipV: true })).toBe('image-mirrored-flipped');
  });
});

describe('review probes', () => {
  it('folds a left turn plus a fine angle into one signed angle', () => {
    expect(totalAngle({ turn: '270', straighten: 0 })).toBe(-90);
    expect(totalAngle({ turn: '180', straighten: 0.1 })).toBe(-179.9);
    expect(totalAngle({ turn: '90', straighten: Number.NaN })).toBe(90);
    expect(plan({ width: 4000, height: 3000 }, { ...base, straighten: 3 }).width).toBe(3744);
  });
});
