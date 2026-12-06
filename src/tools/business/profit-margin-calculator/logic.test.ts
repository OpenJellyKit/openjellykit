import { describe, expect, it } from 'vitest';
import { calculateMargin, marginLadder, marginReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { mode: 'price', cost: 60, price: 100, margin: 40, markup: 50 };

describe('calculateMargin', () => {
  it('gives profit, margin and markup from cost and price', () => {
    const result = calculateMargin(base);
    expect(result.profit).toBe(40);
    expect(result.margin).toBeCloseTo(0.4, 12);
    expect(result.markup).toBeCloseTo(2 / 3, 12);
  });

  it('solves the price for a target margin', () => {
    expect(calculateMargin({ ...base, mode: 'margin' }).price).toBeCloseTo(100, 9);
    const half = calculateMargin({ ...base, mode: 'margin', cost: 37.5, margin: 50 });
    expect(half.price).toBe(75);
    expect(half.markup).toBe(1);
  });

  it('solves the price for a markup', () => {
    const result = calculateMargin({ ...base, mode: 'markup' });
    expect(result.price).toBe(90);
    expect(result.margin).toBeCloseTo(1 / 3, 12);
    expect(result.markup).toBe(0.5);
  });

  it('round-trips: a price from a margin gives that markup back, and the reverse', () => {
    for (const margin of [5, 12.5, 33, 75, 95]) {
      const byMargin = calculateMargin({ ...base, mode: 'margin', margin });
      const byMarkup = calculateMargin({
        ...base,
        mode: 'markup',
        markup: (byMargin.markup ?? 0) * 100,
      });
      expect(byMarkup.price).toBeCloseTo(byMargin.price, 9);
      expect(byMarkup.margin).toBeCloseTo(margin / 100, 12);
    }
  });

  it('handles a loss, a zero cost and tiny or huge amounts', () => {
    const loss = calculateMargin({ ...base, price: 50 });
    expect(loss.profit).toBe(-10);
    expect(loss.margin).toBe(-0.2);
    const free = calculateMargin({ ...base, cost: 0 });
    expect(free.margin).toBe(1);
    expect(free.markup).toBeNull();
    expect(calculateMargin({ ...base, cost: 0.01, price: 0.02 }).markup).toBe(1);
    expect(calculateMargin({ ...base, cost: 1e15, price: 1e15 }).profit).toBe(0);
  });

  it.each([
    [{ ...base, cost: -1 }, 'Enter a cost of zero or more.'],
    [{ ...base, cost: Number.NaN }, 'Enter a cost of zero or more.'],
    [{ ...base, cost: 2e15 }, 'Those amounts are too large to calculate.'],
    [{ ...base, price: 0 }, 'Enter a selling price greater than zero.'],
    [{ ...base, price: 2e15 }, 'Those amounts are too large to calculate.'],
    [{ ...base, mode: 'margin' as const, cost: 0 }, 'Enter a cost greater than zero'],
    [{ ...base, mode: 'margin' as const, margin: 100 }, 'Enter a margin below 100%.'],
    [{ ...base, mode: 'margin' as const, margin: -1001 }, 'Enter a margin of -1,000% or more.'],
    [{ ...base, mode: 'margin' as const, cost: 1e15, margin: 99.99999 }, 'too large'],
    [{ ...base, mode: 'markup' as const, markup: -100 }, 'Enter a markup above -100%.'],
    [{ ...base, mode: 'markup' as const, markup: 100_001 }, 'Enter a markup of 100,000% or less.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => calculateMargin(inputs)).toThrow(message);
  });
});

describe('marginLadder', () => {
  it('pairs each margin with its markup', () => {
    const ladder = marginLadder(60);
    expect(ladder.find((row) => row.margin === 50)).toEqual({ margin: 50, markup: 1, price: 120 });
    expect(ladder.find((row) => row.margin === 20)?.markup).toBe(0.25);
  });
});

describe('marginReadout', () => {
  it('summarises margin and markup together', () => {
    const readout = marginReadout(base);
    expect(readout.summary?.text).toBe(
      'Sell at 100.00 for a 40% margin, which is a 66.67% markup.',
    );
  });

  it('labels a loss and explains an undefined markup', () => {
    expect(marginReadout({ ...base, price: 50 }).summary?.text).toBe(
      'Selling at 50.00 loses 10.00 on each unit.',
    );
    const [stats] = marginReadout({ ...base, cost: 0 }).sections;
    expect(stats?.kind === 'stats' && stats.stats[3]?.value).toBe('Not defined');
  });
});
