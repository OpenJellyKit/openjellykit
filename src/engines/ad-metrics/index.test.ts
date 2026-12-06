import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { breakEvenRoas, MAX_FIGURE, solveRatio } from './index';

const ignored = Number.NaN;

describe('solveRatio', () => {
  it('computes a click-through rate', () => {
    // 250 clicks from 10,000 impressions is 2.5%.
    expect(solveRatio('rate', { rate: ignored, numerator: 250, denominator: 10_000 }, 100)).toEqual(
      { rate: 2.5, numerator: 250, denominator: 10_000 },
    );
  });

  it('computes a CPM and the impressions a budget buys', () => {
    // $500 for 200,000 impressions is $2.50 per thousand.
    expect(
      solveRatio('rate', { rate: ignored, numerator: 500, denominator: 200_000 }, 1000).rate,
    ).toBe(2.5);
    expect(
      solveRatio('denominator', { rate: 2.5, numerator: 500, denominator: ignored }, 1000)
        .denominator,
    ).toBe(200_000);
  });

  it('solves for the numerator', () => {
    // A 3% conversion rate on 1,200 visitors is 36 conversions.
    expect(
      solveRatio('numerator', { rate: 3, numerator: ignored, denominator: 1200 }, 100).numerator,
    ).toBeCloseTo(36, 12);
  });

  it('round-trips through every part', () => {
    const start = { rate: 0, numerator: 1234.56, denominator: 98_765 };
    const full = solveRatio('rate', start, 1000);
    const back = solveRatio('numerator', { ...full, numerator: ignored }, 1000);
    expect(back.numerator).toBeCloseTo(1234.56, 9);
    const again = solveRatio('denominator', { ...full, denominator: ignored }, 1000);
    expect(again.denominator).toBeCloseTo(98_765, 6);
  });

  it('allows zero in the numerator', () => {
    expect(solveRatio('rate', { rate: 0, numerator: 0, denominator: 5 }, 100).rate).toBe(0);
  });

  it('refuses to divide by zero', () => {
    expect(() => solveRatio('rate', { rate: 0, numerator: 5, denominator: 0 }, 100)).toThrow(
      'That figure cannot be zero, because the calculation divides by it.',
    );
    expect(() => solveRatio('denominator', { rate: 0, numerator: 5, denominator: 0 }, 100)).toThrow(
      ToolError,
    );
  });

  it('rejects figures that are not numbers or too large', () => {
    expect(() =>
      solveRatio('rate', { rate: 0, numerator: Number.NaN, denominator: 1 }, 100),
    ).toThrow('Every figure must be a number.');
    expect(() =>
      solveRatio('rate', { rate: 0, numerator: MAX_FIGURE * 10, denominator: 1 }, 100),
    ).toThrow('Those figures are too large to calculate.');
    // Inputs in range, answer out of range.
    expect(() =>
      solveRatio('rate', { rate: 0, numerator: MAX_FIGURE, denominator: 1e-6 }, 100),
    ).toThrow('Those figures are too large to calculate.');
  });

  it('rejects a scale that is not positive', () => {
    expect(() => solveRatio('rate', { rate: 0, numerator: 1, denominator: 1 }, 0)).toThrow(
      RangeError,
    );
  });
});

describe('breakEvenRoas', () => {
  it('is one over the margin', () => {
    expect(breakEvenRoas(0.25)).toBe(4);
    expect(breakEvenRoas(1)).toBe(1);
    expect(breakEvenRoas(0.4)).toBe(2.5);
  });

  it('rejects a margin of zero or less', () => {
    expect(() => breakEvenRoas(0)).toThrow(ToolError);
    expect(() => breakEvenRoas(-0.1)).toThrow(ToolError);
    expect(() => breakEvenRoas(Number.NaN)).toThrow('Every figure must be a number.');
  });
});
