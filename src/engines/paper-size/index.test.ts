import { describe, expect, it } from 'vitest';
import {
  matchPaper,
  orientationOf,
  PAPER_SIZES,
  pointsToInches,
  pointsToMm,
  roundTo,
} from './index';

describe('conversions', () => {
  it('converts points at 72 to the inch', () => {
    expect(pointsToInches(72)).toBe(1);
    expect(pointsToMm(72)).toBeCloseTo(25.4, 10);
    expect(pointsToInches(612)).toBe(8.5);
    expect(pointsToMm(0)).toBe(0);
  });

  it('rounds without trailing noise or negative zero', () => {
    expect(roundTo(595.2756, 2)).toBe(595.28);
    expect(roundTo(72, 2)).toBe(72);
    expect(roundTo(-0.0001, 2)).toBe(0);
    expect(Object.is(roundTo(-0.0001, 2), 0)).toBe(true);
  });
});

describe('PAPER_SIZES', () => {
  it('holds ISO A0 to A10 with the published sides', () => {
    const a = PAPER_SIZES.filter((size) => size.family === 'iso-a');
    expect(a.map((size) => size.name)).toEqual([
      'A0',
      'A1',
      'A2',
      'A3',
      'A4',
      'A5',
      'A6',
      'A7',
      'A8',
      'A9',
      'A10',
    ]);
    expect(a[0]).toMatchObject({ shortMm: 841, longMm: 1189 });
    expect(a[4]).toMatchObject({ id: 'a4', shortMm: 210, longMm: 297 });
    expect(a[10]).toMatchObject({ shortMm: 26, longMm: 37 });
  });

  it('holds B and C series with the published sides', () => {
    expect(PAPER_SIZES.find((size) => size.id === 'b5')).toMatchObject({
      shortMm: 176,
      longMm: 250,
    });
    expect(PAPER_SIZES.find((size) => size.id === 'c4')).toMatchObject({
      shortMm: 229,
      longMm: 324,
    });
    expect(PAPER_SIZES.find((size) => size.id === 'c10')).toMatchObject({
      shortMm: 28,
      longMm: 40,
    });
  });

  it('has unique ids and short sides no longer than long sides', () => {
    expect(new Set(PAPER_SIZES.map((size) => size.id)).size).toBe(PAPER_SIZES.length);
    for (const size of PAPER_SIZES) expect(size.shortMm).toBeLessThanOrEqual(size.longMm);
  });
});

describe('matchPaper', () => {
  it('names A4 from the size PDF writers use', () => {
    const match = matchPaper(595.28, 841.89);
    expect(match.size?.name).toBe('A4');
    expect(match.exact).toBe(true);
    expect(match.offByMm).toBeLessThan(0.1);
  });

  it('names Letter, Legal and Tabloid', () => {
    expect(matchPaper(612, 792).size?.id).toBe('letter');
    expect(matchPaper(612, 1008).size?.id).toBe('legal');
    expect(matchPaper(792, 1224).size?.id).toBe('tabloid');
  });

  it('ignores orientation', () => {
    expect(matchPaper(841.89, 595.28).size?.name).toBe('A4');
    expect(matchPaper(792, 612).size?.id).toBe('letter');
  });

  it('accepts rounding by up to 2 mm and no more', () => {
    // 2 mm is 5.67 points.
    expect(matchPaper(595.28 + 5.5, 841.89).exact).toBe(true);
    const off = matchPaper(595.28 + 6, 841.89);
    expect(off.exact).toBe(false);
    expect(off.size?.name).toBe('A4');
    expect(off.offByMm).toBeCloseTo(2.117, 2);
  });

  it('names presentation slides', () => {
    expect(matchPaper(960, 540).size?.id).toBe('slide-16-9');
    expect(matchPaper(720, 540).size?.id).toBe('slide-4-3');
  });

  it('gives the nearest size for an odd page, marked as not exact', () => {
    const match = matchPaper(100, 200);
    expect(match.exact).toBe(false);
    expect(match.size).not.toBeNull();
  });

  it('handles empty, negative and nonsense sizes', () => {
    expect(matchPaper(0, 842)).toEqual({ size: null, exact: false, offByMm: Infinity });
    expect(matchPaper(Number.NaN, 842).size).toBeNull();
    expect(matchPaper(Infinity, 842).size).toBeNull();
    // Boxes written upside down have negative sides.
    expect(matchPaper(-595.28, -841.89).size?.name).toBe('A4');
  });

  it('copes with a huge page', () => {
    const match = matchPaper(14_400, 14_400);
    expect(match.exact).toBe(false);
    expect(match.size?.name).toBe('B0');
  });
});

describe('orientationOf', () => {
  it('tells portrait, landscape and square apart', () => {
    expect(orientationOf(595, 842)).toBe('portrait');
    expect(orientationOf(842, 595)).toBe('landscape');
    expect(orientationOf(500, 500.4)).toBe('square');
    expect(orientationOf(-842, 595)).toBe('landscape');
  });
});
