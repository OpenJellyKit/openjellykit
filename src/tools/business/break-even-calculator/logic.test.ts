import { describe, expect, it } from 'vitest';
import { breakEven, breakEvenReadout } from './logic';

const base = { fixedCosts: 50_000, price: 25, variableCost: 10, targetProfit: 0 };

describe('breakEven', () => {
  it('matches hand-worked figures', () => {
    // 50,000 / (25 - 10) = 3,333.33 units; revenue 83,333.33.
    const result = breakEven(base);
    expect(result.contribution).toBe(15);
    expect(result.ratio).toBeCloseTo(0.6, 12);
    expect(result.exactUnits).toBeCloseTo(3333.3333, 4);
    expect(result.units).toBe(3334);
    expect(result.revenue).toBeCloseTo(83_333.33, 2);
  });

  it('never rounds a float hair into an extra unit', () => {
    // 3 / 0.1 is 30.000000000000004 in floating point; 30 units of 0.1 cover 3 exactly.
    expect(breakEven({ fixedCosts: 3, price: 0.3, variableCost: 0.2, targetProfit: 0 }).units).toBe(
      30,
    );
    expect(breakEven({ ...base, fixedCosts: 45_000 }).units).toBe(3000);
  });

  it('works out the volume for a target profit', () => {
    const result = breakEven({ ...base, targetProfit: 10_000 });
    expect(result.targetUnits).toBe(4000);
    expect(result.targetRevenue).toBe(100_000);
  });

  it('reaches zero profit at the break-even row and is never negative at or above it', () => {
    const { table, units } = breakEven(base);
    expect(table.map((row) => row.units)).toEqual([0, 834, 1667, 2501, 3334, 4168, 5001, 6668]);
    expect(table[0]?.profit).toBe(-50_000);
    const atBreakEven = table.find((row) => row.units === units);
    expect(atBreakEven?.profit).toBeGreaterThanOrEqual(0);
    expect(atBreakEven?.profit).toBeLessThan(15);
  });

  it('prints a break-even exactly on a whole unit as zero, not a float crumb', () => {
    const { table } = breakEven({ fixedCosts: 3, price: 0.3, variableCost: 0.2, targetProfit: 0 });
    expect(table[4]).toEqual({ units: 30, revenue: 9, totalCost: 9, profit: 0 });
  });

  it('needs no sales when there are no fixed costs', () => {
    const result = breakEven({ ...base, fixedCosts: 0 });
    expect(result.units).toBe(0);
    expect(result.table[1]?.units).toBe(0);
  });

  it('handles fractional prices and very large costs', () => {
    expect(
      breakEven({ fixedCosts: 1000, price: 0.99, variableCost: 0.49, targetProfit: 0 }).units,
    ).toBe(2000);
    expect(breakEven({ ...base, fixedCosts: 1e15 }).units).toBe(66_666_666_666_667);
  });

  it.each([
    [{ ...base, fixedCosts: -1 }, 'Enter fixed costs of zero or more.'],
    [{ ...base, price: 0 }, 'Enter a selling price greater than zero.'],
    [{ ...base, price: Number.NaN }, 'Enter a selling price greater than zero.'],
    [{ ...base, variableCost: -1 }, 'Enter a variable cost of zero or more.'],
    [{ ...base, targetProfit: -5 }, 'Enter a target profit of zero or more.'],
    [{ ...base, variableCost: 25 }, 'The selling price must be higher than the variable cost'],
    [{ ...base, fixedCosts: 1e16 }, 'Those amounts are too large to calculate.'],
    [{ fixedCosts: 1e15, price: 1e9, variableCost: 1e9 - 0.001, targetProfit: 0 }, 'too large'],
  ])('rejects %o', (inputs, message) => {
    expect(() => breakEven(inputs)).toThrow(message);
  });
});

describe('breakEvenReadout', () => {
  it('summarises the break-even point', () => {
    const readout = breakEvenReadout(base);
    expect(readout.summary?.text).toBe(
      'Sell 3,334 units (83,333.33 in revenue) to cover all costs.',
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Units to break even',
      value: '3,334',
      hint: 'Exactly 3,333.33, rounded up to whole units',
    });
  });

  it('shows the target rows only when a target is set', () => {
    expect(breakEvenReadout(base).sections.some((part) => part.kind === 'rows')).toBe(false);
    const withTarget = breakEvenReadout({ ...base, targetProfit: 10_000 });
    expect(withTarget.sections.some((part) => part.kind === 'rows')).toBe(true);
  });
});
