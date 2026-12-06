import { describe, expect, it } from 'vitest';
import {
  compensatedSum,
  decimalPlaces,
  decimalSum,
  formatDecimal,
  readNumber,
  roundTo,
  snap,
  tidy,
} from './index';

describe('readNumber', () => {
  it('reads signs, decimals, leading and trailing points and exponents', () => {
    expect(['-3.5', '+4', '.25', '7.', '2e3', '1E-2', '0'].map(readNumber)).toEqual([
      -3.5, 4, 0.25, 7, 2000, 0.01, 0,
    ]);
  });

  it('accepts the typographic minus sign', () => {
    expect(readNumber('\u22124.5')).toBe(-4.5);
  });

  it('refuses anything that is not plainly a number', () => {
    for (const bad of [
      '',
      ' 1',
      'ten',
      '5kg',
      '$5',
      '1,5',
      '0x10',
      'Infinity',
      'NaN',
      '1e999',
      '--1',
      '1.2.3',
      '\u0661\u0662',
      '1_000',
    ]) {
      expect(readNumber(bad), bad).toBeUndefined();
    }
  });
});

describe('compensatedSum and tidy', () => {
  it('adds decimals without binary noise', () => {
    expect(tidy(compensatedSum([0.1, 0.2]))).toBe(0.3);
    expect(tidy(compensatedSum(Array.from({ length: 10 }, () => 0.1)))).toBe(1);
  });

  it('keeps small values that a plain loop would lose', () => {
    expect(compensatedSum([1e16, 1, -1e16])).toBe(1);
  });

  it('turns negative zero into zero', () => {
    expect(Object.is(tidy(-0), 0)).toBe(true);
  });
});

describe('decimalSum', () => {
  it('removes the noise left by cancelling decimals', () => {
    expect(decimalSum([-1.1, -2.2, 3.3])).toBe(0);
    expect(decimalSum([0.1, 0.2])).toBe(0.3);
    expect(decimalSum([1e-12, 3e-12])).toBe(4e-12);
  });

  it('gives zero for nothing and Infinity for a total out of range', () => {
    expect(decimalSum([])).toBe(0);
    expect(decimalSum([1e308, 1e308])).toBe(Infinity);
  });

  it('adds a hundred thousand tenths exactly', () => {
    expect(decimalSum(Array.from({ length: 100_000 }, () => 0.1))).toBe(10_000);
  });
});

describe('snap', () => {
  it('rounds to the given places and leaves what it cannot', () => {
    expect(snap(-4.440892098500626e-16, 1)).toBe(0);
    expect(Object.is(snap(-4.440892098500626e-16, 1), 0)).toBe(true);
    expect(snap(1e-200, 150)).toBe(1e-200);
    expect(snap(Infinity, 2)).toBe(Infinity);
  });
});

describe('decimalPlaces', () => {
  it('counts the places of the shortest decimal form', () => {
    expect(decimalPlaces(0.125)).toBe(3);
    expect(decimalPlaces(2e-7)).toBe(7);
    expect(decimalPlaces(-1.5)).toBe(1);
    expect(decimalPlaces(1200)).toBe(0);
    expect(decimalPlaces(0)).toBe(0);
  });
});

describe('roundTo', () => {
  it('rounds half away from zero on the decimal value', () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(2.5, 0)).toBe(3);
    expect(roundTo(-2.5, 0)).toBe(-3);
    expect(roundTo(-1.005, 2)).toBe(-1.01);
    expect(roundTo(80.7, 0)).toBe(81);
  });

  it('leaves tiny values at zero and very large ones as they are', () => {
    expect(roundTo(1e-300, 2)).toBe(0);
    expect(roundTo(-0.001, 2)).toBe(0);
    expect(roundTo(1e20, 2)).toBe(1e20);
  });
});

describe('formatDecimal', () => {
  it('shows up to fifteen significant digits by default', () => {
    expect(formatDecimal(1 / 3, 'auto')).toBe('0.333333333333333');
    expect(formatDecimal(1234567.5, 'auto')).toBe('1,234,567.5');
    expect(formatDecimal(123456789012345, 'auto')).toBe('123,456,789,012,345');
    expect(formatDecimal(0.1 + 0.7, 'auto')).toBe('0.8');
  });

  it('switches to scientific form at the extremes', () => {
    expect(formatDecimal(1.5e-10, 'auto')).toBe('1.5e-10');
    expect(formatDecimal(3e25, 'auto')).toBe('3e+25');
    expect(formatDecimal(0, 'auto')).toBe('0');
  });

  it('keeps exactly the chosen decimal places', () => {
    expect(formatDecimal(80.7, 0)).toBe('81');
    expect(formatDecimal(80.7, 2)).toBe('80.70');
    expect(formatDecimal(1 / 3, 4)).toBe('0.3333');
    expect(formatDecimal(-0.001, 1)).toBe('0.0');
  });

  it('formats non-finite values as a dash and auto by default', () => {
    expect(formatDecimal(Number.NaN)).toBe('–');
    expect(formatDecimal(0.1 + 0.2)).toBe('0.3');
  });
});
