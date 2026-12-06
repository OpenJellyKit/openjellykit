import { describe, expect, it } from 'vitest';
import {
  effectiveDpi,
  gcd,
  nearestNamedRatio,
  pixelsForPrint,
  pixelsPerInch,
  printInches,
  reduceRatio,
  scaleKeepingRatio,
  screenSize,
} from './index';
import { s } from './strings';

describe('gcd', () => {
  it('matches hand-worked answers', () => {
    expect(gcd(1920, 1080)).toBe(120);
    expect(gcd(17, 5)).toBe(1);
    expect(gcd(0, 9)).toBe(9);
    expect(gcd(-12, 18)).toBe(6);
  });
});

describe('reduceRatio', () => {
  it('reduces common screen sizes', () => {
    expect(reduceRatio(1920, 1080)).toEqual({ a: 16, b: 9 });
    expect(reduceRatio(1080, 1920)).toEqual({ a: 9, b: 16 });
    expect(reduceRatio(1280, 1024)).toEqual({ a: 5, b: 4 });
    expect(reduceRatio(1366, 768)).toEqual({ a: 683, b: 384 });
    expect(reduceRatio(3440, 1440)).toEqual({ a: 43, b: 18 });
    expect(reduceRatio(7, 7)).toEqual({ a: 1, b: 1 });
  });

  it('keeps decimals exact', () => {
    expect(reduceRatio(2.35, 1)).toEqual({ a: 47, b: 20 });
    expect(reduceRatio(1.5, 0.75)).toEqual({ a: 2, b: 1 });
    expect(reduceRatio(0.1, 0.3)).toEqual({ a: 1, b: 3 });
  });

  it('handles very large and very small sizes', () => {
    expect(reduceRatio(1e12, 5e11)).toEqual({ a: 2, b: 1 });
    expect(reduceRatio(0.000001, 0.000002)).toEqual({ a: 1, b: 2 });
    expect(() => reduceRatio(1e20, 3)).toThrow(s.tooLarge);
  });

  it('refuses sizes it cannot reduce', () => {
    expect(() => reduceRatio(0, 5)).toThrow(s.notPositive);
    expect(() => reduceRatio(-4, 3)).toThrow(s.notPositive);
    expect(() => reduceRatio(Number.NaN, 3)).toThrow(s.notPositive);
    expect(() => reduceRatio(Infinity, 3)).toThrow(s.notPositive);
    expect(() => reduceRatio(1.1234567, 1)).toThrow(s.tooPrecise);
    expect(() => reduceRatio(1e-7, 1)).toThrow(s.tooPrecise);
  });
});

describe('nearestNamedRatio', () => {
  it('names exact ratios in either orientation', () => {
    expect(nearestNamedRatio(1920, 1080)).toEqual({ label: '16:9', exact: true, difference: 0 });
    expect(nearestNamedRatio(1080, 1920)?.label).toBe('9:16');
    expect(nearestNamedRatio(1080, 1080)?.label).toBe('1:1');
    expect(nearestNamedRatio(6000, 4000)?.label).toBe('3:2');
    expect(nearestNamedRatio(1920, 1200)?.label).toBe('16:10');
  });

  it('names near misses and says so', () => {
    const laptop = nearestNamedRatio(1366, 768);
    expect(laptop?.label).toBe('16:9');
    expect(laptop?.exact).toBe(false);
    expect(laptop?.difference).toBeCloseTo(1366 / 768 / (16 / 9) - 1, 12);
    expect(nearestNamedRatio(3440, 1440)?.label).toBe('2.39:1');
  });

  it('returns null when nothing is close', () => {
    expect(nearestNamedRatio(1000, 700)).toBeNull();
    expect(nearestNamedRatio(10, 1)).toBeNull();
  });
});

describe('scaleKeepingRatio', () => {
  it('derives the other side', () => {
    expect(scaleKeepingRatio({ a: 16, b: 9 }, 'width', 1280)).toEqual({ width: 1280, height: 720 });
    expect(scaleKeepingRatio({ a: 16, b: 9 }, 'height', 1080)).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(scaleKeepingRatio({ a: 4, b: 3 }, 'width', 1000).height).toBeCloseTo(750, 12);
    expect(scaleKeepingRatio({ a: 3, b: 2 }, 'height', 1).width).toBe(1.5);
  });

  it('refuses a zero side', () => {
    expect(() => scaleKeepingRatio({ a: 16, b: 9 }, 'width', 0)).toThrow(s.notPositive);
  });
});

describe('screens', () => {
  it('finds the PPI of known panels', () => {
    // 27-inch 2560 × 1440: about 108.8 PPI, as manufacturers list it.
    expect(pixelsPerInch(2560, 1440, 27)).toBeCloseTo(108.786, 3);
    // 24-inch 1920 × 1080: about 91.79 PPI.
    expect(pixelsPerInch(1920, 1080, 24)).toBeCloseTo(91.788, 3);
    // A 3:4:5 triangle: 3000 × 4000 pixels over 10 inches is exactly 500 PPI.
    expect(pixelsPerInch(3000, 4000, 10)).toBe(500);
  });

  it('finds the physical size of a screen', () => {
    const size = screenSize(3000, 4000, 10);
    expect(size.width).toBeCloseTo(6, 12);
    expect(size.height).toBeCloseTo(8, 12);
  });

  it('refuses a zero diagonal', () => {
    expect(() => pixelsPerInch(1920, 1080, 0)).toThrow(s.notPositive);
    expect(() => screenSize(1920, 0, 24)).toThrow(s.notPositive);
  });
});

describe('print', () => {
  it('converts between pixels, inches and DPI', () => {
    expect(printInches(3000, 300)).toBe(10);
    expect(printInches(1, 300)).toBeCloseTo(1 / 300, 15);
    expect(pixelsForPrint(4, 300)).toBe(1200);
    expect(pixelsForPrint(8.27, 300)).toBe(2481);
    expect(pixelsForPrint(0.1 * 3, 1000)).toBe(300);
    expect(effectiveDpi(2400, 8)).toBe(300);
  });

  it('refuses zero and negative values', () => {
    expect(() => printInches(100, 0)).toThrow(s.notPositive);
    expect(() => pixelsForPrint(-1, 300)).toThrow(s.notPositive);
    expect(() => effectiveDpi(100, 0)).toThrow(s.notPositive);
  });
});
