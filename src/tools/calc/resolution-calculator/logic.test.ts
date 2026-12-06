import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { calculate, MAX_SIDE, resolve } from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const base: Inputs = { width: 3840, height: 2160, diagonal: 27, unit: 'in' };

function stats(readout: Readout) {
  return (readout.sections[0] as Extract<ReadoutSection, { kind: 'stats' }>).stats;
}
function rows(readout: Readout) {
  return (readout.sections[1] as Extract<ReadoutSection, { kind: 'rows' }>).rows;
}

describe('resolve', () => {
  it('matches published figures for a 27-inch 4K monitor', () => {
    const r = resolve(base);
    // sqrt(3840² + 2160²) / 27 = 163.18 PPI, the figure manufacturers list.
    expect(r.ppi).toBeCloseTo(163.18, 2);
    expect(r.totalPixels).toBe(8_294_400);
    expect(r.megapixels).toBeCloseTo(8.2944, 10);
    expect(r.ratio).toEqual({ a: 16, b: 9 });
    expect(r.named?.label).toBe('16:9');
    expect(r.pitchMm).toBeCloseTo(0.15566, 4);
    expect(r.sizeInches.width).toBeCloseTo(23.53, 2);
    expect(r.sizeInches.height).toBeCloseTo(13.24, 2);
  });

  it('agrees with a hand-checked 3:4:5 case', () => {
    const r = resolve({ width: 3000, height: 4000, diagonal: 10, unit: 'in' });
    expect(r.ppi).toBe(500);
    expect(r.diagonalPixels).toBe(5000);
    expect(r.ratio).toEqual({ a: 3, b: 4 });
    expect(r.named?.label).toBe('3:4');
    expect(r.sizeInches.width).toBeCloseTo(6, 12);
  });

  it('takes the diagonal in centimetres', () => {
    const inches = resolve(base);
    const cm = resolve({ ...base, diagonal: 27 * 2.54, unit: 'cm' });
    expect(cm.ppi).toBeCloseTo(inches.ppi, 10);
  });

  it('finds the distance at which pixels blend', () => {
    // 1 / (PPI × tan(1′)) ≈ 3437.75 / PPI inches.
    const r = resolve({ width: 3000, height: 4000, diagonal: 10, unit: 'in' });
    expect(r.blendInches).toBeCloseTo(3437.747 / 500, 3);
  });

  it('handles the smallest and largest sizes', () => {
    expect(resolve({ width: 1, height: 1, diagonal: 1, unit: 'in' }).ppi).toBeCloseTo(
      Math.SQRT2,
      12,
    );
    const huge = resolve({ width: MAX_SIDE, height: MAX_SIDE, diagonal: 100, unit: 'in' });
    expect(huge.totalPixels).toBe(1e12);
    expect(huge.ratio).toEqual({ a: 1, b: 1 });
  });

  it('refuses impossible input with a message', () => {
    expect(() => resolve({ ...base, width: 0 })).toThrow(s.enterPixels);
    expect(() => resolve({ ...base, height: Number.NaN })).toThrow(s.enterPixels);
    expect(() => resolve({ ...base, width: 1920.5 })).toThrow(s.wholePixels);
    expect(() => resolve({ ...base, width: MAX_SIDE + 1 })).toThrow(s.tooManyPixels('1,000,000'));
    expect(() => resolve({ ...base, diagonal: 0 })).toThrow(s.enterDiagonal);
    expect(() => resolve({ ...base, diagonal: -5 })).toThrow(s.enterDiagonal);
  });
});

describe('calculate', () => {
  it('formats the headline figures', () => {
    const readout = calculate(base);
    expect(stats(readout)[0]?.value).toBe(s.ppiValue('163.18'));
    expect(stats(readout)[1]?.value).toBe(s.megapixelsValue('8.29'));
    expect(stats(readout)[2]).toMatchObject({ value: '16:9', hint: s.exactly('16:9') });
    expect(rows(readout)[0]?.value).toBe('8,294,400');
    expect(rows(readout)[2]?.value).toBe(s.inchesSize('23.53', '13.24'));
  });

  it('names near ratios and odd ones honestly', () => {
    expect(stats(calculate({ ...base, width: 1366, height: 768 }))[2]?.hint).toBe(
      s.closeTo('16:9'),
    );
    expect(stats(calculate({ ...base, width: 1000, height: 700 }))[2]?.hint).toBe(s.noCommonName);
  });
});
