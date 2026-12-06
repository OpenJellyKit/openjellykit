import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  add,
  compare,
  decimalExpansion,
  divide,
  formatFraction,
  fromNumber,
  multiply,
  parseRational,
  rational,
  subtract,
  toDecimalString,
  toMixed,
} from './index';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const r = (text: string) => formatFraction(parseRational(text));

describe('rational', () => {
  it('reduces and keeps the denominator positive', () => {
    expect(rational(6n, 8n)).toEqual({ num: 3n, den: 4n });
    expect(rational(3n, -6n)).toEqual({ num: -1n, den: 2n });
    expect(rational(0n, -5n)).toEqual({ num: 0n, den: 1n });
    expect(errorOf(() => rational(1n, 0n)).message).toBe(s.zeroDenominator);
  });

  it('does exact arithmetic', () => {
    expect(add(rational(1n, 3n), rational(1n, 6n))).toEqual(rational(1n, 2n));
    expect(subtract(rational(1n, 2n), rational(3n, 4n))).toEqual(rational(-1n, 4n));
    expect(multiply(rational(2n, 3n), rational(9n, 4n))).toEqual(rational(3n, 2n));
    expect(divide(rational(1n, 2n), rational(-1n, 4n))).toEqual(rational(-2n));
    expect(errorOf(() => divide(rational(1n), rational(0n))).message).toBe(s.divideByZero);
    expect(add(fromNumber(0.1), fromNumber(0.2))).toEqual(rational(3n, 10n));
    expect(compare(rational(1n, 3n), rational(33n, 100n))).toBe(1);
    expect(compare(rational(2n, 4n), rational(1n, 2n))).toBe(0);
  });
});

describe('parseRational', () => {
  it('reads every supported form', () => {
    expect(r('7')).toBe('7');
    expect(r(' -0.75 ')).toBe('-3/4');
    expect(r('.5')).toBe('1/2');
    expect(r('5.')).toBe('5');
    expect(r('1.5e3')).toBe('1500');
    expect(r('2.5E-3')).toBe('1/400');
    expect(r('3/4')).toBe('3/4');
    expect(r('6 / -8')).toBe('-3/4');
    expect(r('1.5/0.25')).toBe('6');
    expect(r('1 1/2')).toBe('3/2');
    expect(r('-2   3/4')).toBe('-11/4');
    expect(r('0 0/5')).toBe('0');
  });

  it('accepts the typographic minus and fraction slash', () => {
    expect(r('−3⁄4')).toBe('-3/4');
    expect(r('1⁄2')).toBe('1/2');
  });

  it('keeps huge values exact', () => {
    const big = `${'9'.repeat(150)}/${'3'.repeat(40)}`;
    expect(parseRational(big)).toEqual(rational(BigInt('9'.repeat(150)), BigInt('3'.repeat(40))));
    expect(r('1e300')).toBe(`1${'0'.repeat(300)}`);
  });

  it('refuses what it cannot read, with a message for the person', () => {
    expect(errorOf(() => parseRational('  ')).message).toBe(s.empty);
    const bad = errorOf(() => parseRational('one half'));
    expect(bad.message).toBe(s.notANumber('one half'));
    expect(bad.detail).toBe(s.forms);
    expect(errorOf(() => parseRational('1/2/3')).message).toBe(s.notANumber('1/2/3'));
    expect(errorOf(() => parseRational('½')).message).toBe(s.notANumber('½'));
    expect(errorOf(() => parseRational('3/0')).message).toBe(s.zeroDenominator);
    expect(errorOf(() => parseRational('1 1/0')).message).toBe(s.zeroDenominator);
    expect(errorOf(() => parseRational('1e999')).message).toBe(s.exponentTooLarge);
    expect(errorOf(() => parseRational('1'.repeat(201))).message).toBe(s.tooLong(200));
  });
});

describe('fromNumber', () => {
  it('takes the decimal a person typed, not the binary approximation', () => {
    expect(fromNumber(0.1)).toEqual(rational(1n, 10n));
    expect(fromNumber(-2.5)).toEqual(rational(-5n, 2n));
    expect(fromNumber(1.5e-7)).toEqual(rational(3n, 20_000_000n));
    expect(fromNumber(1e21)).toEqual(rational(10n ** 21n));
    expect(errorOf(() => fromNumber(Number.NaN)).message).toBe(s.notFinite);
    expect(errorOf(() => fromNumber(Infinity)).message).toBe(s.notFinite);
  });
});

describe('toMixed', () => {
  it('splits off the whole part, sign outside', () => {
    expect(toMixed(rational(-7n, 4n))).toEqual({ negative: true, whole: 1n, num: 3n, den: 4n });
    expect(toMixed(rational(8n, 4n))).toEqual({ negative: false, whole: 2n, num: 0n, den: 1n });
    expect(toMixed(rational(1n, 3n))).toEqual({ negative: false, whole: 0n, num: 1n, den: 3n });
  });
});

describe('decimalExpansion', () => {
  it('finds terminating and repeating expansions', () => {
    expect(decimalExpansion(rational(3n, 8n))).toEqual({
      negative: false,
      whole: 0n,
      fixed: '375',
      repeating: '',
      truncated: false,
    });
    expect(decimalExpansion(rational(-1n, 6n))).toEqual({
      negative: true,
      whole: 0n,
      fixed: '1',
      repeating: '6',
      truncated: false,
    });
    expect(decimalExpansion(rational(22n, 7n)).repeating).toBe('142857');
    expect(decimalExpansion(rational(1n, 97n), 200).repeating).toHaveLength(96);
    expect(decimalExpansion(rational(5n))).toEqual({
      negative: false,
      whole: 5n,
      fixed: '',
      repeating: '',
      truncated: false,
    });
  });

  it('stops at the digit limit when the cycle is longer', () => {
    const result = decimalExpansion(rational(1n, 97n), 20);
    expect(result.truncated).toBe(true);
    expect(result.fixed).toBe('01030927835051546391');
  });

  it('detects a cycle that closes exactly at the limit', () => {
    expect(decimalExpansion(rational(1n, 7n), 6)).toMatchObject({
      repeating: '142857',
      truncated: false,
    });
  });
});

describe('toDecimalString', () => {
  it('rounds half away from zero and drops trailing zeros', () => {
    expect(toDecimalString(rational(2n, 3n), 4)).toBe('0.6667');
    expect(toDecimalString(rational(-2n, 3n), 4)).toBe('-0.6667');
    expect(toDecimalString(rational(1n, 8n), 2)).toBe('0.13');
    expect(toDecimalString(rational(5n, 2n))).toBe('2.5');
    expect(toDecimalString(rational(-1n, 10n ** 20n), 12)).toBe('0');
    expect(toDecimalString(rational(10n ** 30n))).toBe(`1${'0'.repeat(30)}`);
  });
});
