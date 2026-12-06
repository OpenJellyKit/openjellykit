import { describe, expect, it } from 'vitest';
import {
  calculate,
  formatRational,
  gcd,
  simplifyRatio,
  solveProportion,
  toRational,
  type Inputs,
} from './logic';

const base: Inputs = { mode: 'simplify', missing: 'd', a: 1920, b: 1080, c: 1280, d: 720 };

function rowValues(inputs: Inputs, index = 1): string[] {
  const section = calculate(inputs).sections[index];
  if (section?.kind !== 'rows') throw new Error('no rows');
  return section.rows.map((row) => row.value);
}

describe('helpers', () => {
  it('finds greatest common divisors', () => {
    expect(gcd(1920n, 1080n)).toBe(120n);
    expect(gcd(-12n, 18n)).toBe(6n);
    expect(gcd(0n, 5n)).toBe(5n);
  });

  it('reads typed decimals exactly', () => {
    expect(toRational(0.1)).toEqual({ num: 1n, den: 10n });
    expect(toRational(-2.5)).toEqual({ num: -5n, den: 2n });
    expect(toRational(42)).toEqual({ num: 42n, den: 1n });
    expect(() => toRational(1e21)).toThrow('Use numbers with at most 10 decimal places');
    expect(() => toRational(0.00000000001)).toThrow('Use numbers with at most 10 decimal places');
    expect(() => toRational(Number.NaN)).toThrow('Enter a number for every term.');
  });

  it('formats fractions as rounded decimals', () => {
    expect(formatRational({ num: 16n, den: 3n })).toBe('5.3333333333');
    expect(formatRational({ num: 2n, den: 3n }, 2)).toBe('0.67');
    expect(formatRational({ num: -1n, den: 8n })).toBe('-0.125');
    expect(formatRational({ num: 1234567n, den: 1n })).toBe('1,234,567');
    expect(formatRational({ num: -1n, den: 1000n }, 2)).toBe('0');
    expect(formatRational({ num: 1n, den: 200n }, 2)).toBe('0.01');
  });
});

describe('simplifyRatio', () => {
  it.each([
    [1920, 1080, [16n, 9n]],
    [10, 4, [5n, 2n]],
    [7, 13, [7n, 13n]],
    [0.1, 0.3, [1n, 3n]],
    [1.5, 2.25, [2n, 3n]],
    [999999999999999, 3, [333333333333333n, 1n]],
  ])('%s : %s', (a, b, expected) => {
    expect(simplifyRatio(a, b)).toEqual(expected);
  });

  it('refuses zero, negative and missing terms', () => {
    expect(() => simplifyRatio(0, 5)).toThrow(
      'Both terms of a ratio to simplify must be greater than zero.',
    );
    expect(() => simplifyRatio(-2, 5)).toThrow('greater than zero');
    expect(() => simplifyRatio(Number.NaN, 5)).toThrow('Enter a number for every term.');
  });
});

describe('solveProportion', () => {
  const terms = { a: 2, b: 3, c: 8, d: 12 };
  it('solves for each position', () => {
    expect(solveProportion(terms, 'd').value).toEqual({ num: 12n, den: 1n });
    expect(solveProportion(terms, 'c').value).toEqual({ num: 8n, den: 1n });
    expect(solveProportion(terms, 'b').value).toEqual({ num: 3n, den: 1n });
    expect(solveProportion(terms, 'a').value).toEqual({ num: 2n, den: 1n });
  });

  it('ignores the value typed into the unknown', () => {
    expect(solveProportion({ ...terms, d: Number.NaN }, 'd').value).toEqual({ num: 12n, den: 1n });
  });

  it('is exact with decimals and negatives', () => {
    expect(solveProportion({ a: 0.1, b: 0.2, c: 0.3, d: 0 }, 'd').value).toEqual({
      num: 3n,
      den: 5n,
    });
    expect(solveProportion({ a: -4, b: 6, c: 10, d: 0 }, 'd').value).toEqual({
      num: -15n,
      den: 1n,
    });
  });

  it('refuses a division by zero, naming the term', () => {
    expect(() => solveProportion({ ...terms, a: 0 }, 'd')).toThrow(
      'A cannot be zero here: the unknown is found by dividing by it.',
    );
    expect(() => solveProportion({ ...terms, b: 0 }, 'c')).toThrow('B cannot be zero here');
  });

  it('asks for missing terms', () => {
    expect(() => solveProportion({ ...terms, c: Number.NaN }, 'd')).toThrow(
      'Enter a number for every term.',
    );
  });
});

describe('calculate', () => {
  it('simplifies the sample', () => {
    const stats = calculate(base).sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('16 : 9');
    expect(rowValues(base)).toEqual(['16 : 9', '1 : 0.5625', '1.7778 : 1']);
    expect(rowValues(base, 2)).toEqual(['64%', '36%']);
  });

  it('solves the sample and shows the working', () => {
    const readout = calculate({ ...base, mode: 'solve' });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({ label: 'D =', value: '720' });
    expect(rowValues({ ...base, mode: 'solve' })).toEqual([
      '1,920 : 1,080 = 1,280 : 720',
      'D = 1,080 × 1,280 ÷ 1,920',
    ]);
    expect(readout.sections).toHaveLength(2);
  });

  it('gives the exact fraction when the decimal is rounded', () => {
    const inputs: Inputs = { ...base, mode: 'solve', missing: 'c', a: 3, b: 7, d: 2 };
    const readout = calculate(inputs);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('0.8571428571');
    expect(rowValues(inputs)[2]).toBe('6/7');
    expect(readout.sections[2]?.kind).toBe('note');
  });
});

describe('small numbers', () => {
  it('accepts numbers JavaScript writes with an exponent, up to ten decimal places', () => {
    expect(toRational(0.0000001)).toEqual({ num: 1n, den: 10_000_000n });
    expect(toRational(0.00000001)).toEqual({ num: 1n, den: 100_000_000n });
    expect(toRational(0.0000000025)).toEqual({ num: 1n, den: 400_000_000n });
    expect(toRational(-0.00000012)).toEqual({ num: -3n, den: 25_000_000n });
    expect(simplifyRatio(0.0000003, 0.0000009)).toEqual([1n, 3n]);
    expect(() => toRational(0.00000000001)).toThrow(
      'Use numbers with at most 10 decimal places and 15 digits before the point.',
    );
    expect(() => toRational(1.5e-10)).toThrow('Use numbers with at most 10 decimal places');
    expect(() => toRational(1e-13)).toThrow('Use numbers with at most 10 decimal places');
    expect(() => toRational(Number.MIN_VALUE)).toThrow('Use numbers with at most 10 decimal');
  });
});
