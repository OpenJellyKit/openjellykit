import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { factorial, factorialReadout, trailingZeros } from './logic';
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

function naive(n: number): bigint {
  let result = 1n;
  for (let i = 2; i <= n; i++) result *= BigInt(i);
  return result;
}

describe('factorial', () => {
  it('matches known values', () => {
    expect(factorial(0)).toBe(1n);
    expect(factorial(1)).toBe(1n);
    expect(factorial(5)).toBe(120n);
    expect(factorial(20)).toBe(2_432_902_008_176_640_000n);
    expect(factorial(25)).toBe(15_511_210_043_330_985_984_000_000n);
  });

  it('agrees with a plain loop across the split points', () => {
    for (const n of [15, 16, 17, 33, 100, 257]) expect(factorial(n)).toBe(naive(n));
  });

  it('gives the published digit counts', () => {
    expect(factorial(100).toString()).toHaveLength(158);
    expect(factorial(1000).toString()).toHaveLength(2568);
    expect(factorial(10_000).toString()).toHaveLength(35_660);
  });

  it('refuses what it cannot compute', () => {
    expect(errorOf(() => factorial(Number.NaN)).message).toBe(s.enterN);
    expect(errorOf(() => factorial(2.5)).message).toBe(s.notWhole);
    expect(errorOf(() => factorial(-1)).message).toBe(s.negative);
    expect(errorOf(() => factorial(10_001)).message).toBe(s.tooLarge('10,000'));
  });
});

describe('trailingZeros', () => {
  it('counts factors of five', () => {
    expect(trailingZeros(4)).toBe(0);
    expect(trailingZeros(25)).toBe(6);
    expect(trailingZeros(100)).toBe(24);
    expect(trailingZeros(10_000)).toBe(2499);
    const digits = factorial(1000).toString();
    expect(digits.length - digits.replace(/0+$/, '').length).toBe(trailingZeros(1000));
  });
});

describe('factorialReadout', () => {
  it('summarises the result', () => {
    expect(factorialReadout({ n: 25 }).summary?.text).toBe(s.summary('25', '26'));
    expect(factorialReadout({ n: 0 }).summary?.text).toBe(s.summaryOne('0'));
    const code = factorialReadout({ n: 5 }).sections.find((section) => section.kind === 'code');
    expect(code?.kind === 'code' && code.text).toBe('120');
  });
});
