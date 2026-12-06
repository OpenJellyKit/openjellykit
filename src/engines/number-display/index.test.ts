import { describe, expect, it } from 'vitest';
import {
  formatComplex,
  formatReal,
  fromLog10,
  scientificFromDigits,
  superscript,
  tidy,
  timesTenTo,
} from './index';

describe('superscript', () => {
  it('writes digits and minus signs raised', () => {
    expect(superscript(1234567890)).toBe('¹²³⁴⁵⁶⁷⁸⁹⁰');
    expect(superscript(-12)).toBe('⁻¹²');
    expect(superscript(10n ** 20n)).toBe(`¹${'⁰'.repeat(20)}`);
  });
});

describe('tidy', () => {
  it('removes binary noise', () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(tidy(1.1 * 1.1)).toBe(1.21);
    expect(tidy(-0)).toBe(0);
    expect(tidy(Infinity)).toBe(Infinity);
    expect(tidy(2 / 3, 4)).toBe(0.6667);
  });
});

describe('formatReal', () => {
  it('prints plain numbers between 10⁻⁶ and 10¹⁵', () => {
    expect(formatReal(0.1 + 0.2)).toBe('0.3');
    expect(formatReal(1024)).toBe('1024');
    expect(formatReal(-123.456)).toBe('-123.456');
    expect(formatReal(Math.SQRT2)).toBe('1.41421356237310'.replace(/0$/, ''));
    expect(formatReal(0.000001)).toBe('0.000001');
    expect(formatReal(999_999_999_999_999)).toBe('999999999999999');
    expect(formatReal(-0)).toBe('0');
  });

  it('switches to scientific notation outside that range', () => {
    expect(formatReal(1e15)).toBe('1 × 10¹⁵');
    expect(formatReal(6.02214076e23)).toBe('6.02214076 × 10²³');
    expect(formatReal(-1.5e-9)).toBe('-1.5 × 10⁻⁹');
    expect(formatReal(Number.MAX_VALUE)).toBe('1.79769313486232 × 10³⁰⁸');
    expect(formatReal(5e-324)).toBe('4.94065645841247 × 10⁻³²⁴');
  });

  it('names the values that are not finite', () => {
    expect(formatReal(Infinity)).toBe('∞');
    expect(formatReal(-Infinity)).toBe('-∞');
    expect(formatReal(Number.NaN)).toBe('NaN');
  });

  it('honours fewer digits', () => {
    expect(formatReal(Math.PI, 6)).toBe('3.14159');
    expect(formatReal(123_456_789, 3)).toBe('123000000');
  });
});

describe('fromLog10', () => {
  it('writes magnitudes beyond a double', () => {
    expect(fromLog10(1000)).toBe('1 × 10¹⁰⁰⁰');
    expect(fromLog10(1000 + Math.log10(2), true)).toBe('-2 × 10¹⁰⁰⁰');
    expect(fromLog10(-400)).toBe('1 × 10⁻⁴⁰⁰');
    expect(fromLog10(2)).toBe('100');
    expect(fromLog10(Math.log10(9.9999999999999999))).toBe('10');
  });
});

describe('formatComplex', () => {
  it('writes a + bi forms', () => {
    expect(formatComplex(3, 4)).toBe('3 + 4i');
    expect(formatComplex(3, -4)).toBe('3 - 4i');
    expect(formatComplex(0, -1)).toBe('-i');
    expect(formatComplex(0, 2.5)).toBe('2.5i');
    expect(formatComplex(-1, 1e-20)).toBe('-1 + 1 × 10⁻²⁰i');
    expect(formatComplex(5, 0)).toBe('5');
  });
});

describe('timesTenTo', () => {
  it('joins a mantissa and an exponent', () => {
    expect(timesTenTo('2.5', -3)).toBe('2.5 × 10⁻³');
  });
});

describe('scientificFromDigits', () => {
  it('rounds to ten significant digits', () => {
    expect(scientificFromDigits('15511210043330985984000000')).toBe('1.551121004 × 10²⁵');
    expect(scientificFromDigits('99999999999')).toBe('1 × 10¹¹');
    expect(scientificFromDigits('120')).toBe('120');
    expect(scientificFromDigits('1234567890')).toBe('1234567890');
  });
});
