import { describe, expect, it } from 'vitest';
import { inflationReadout, projectInflation } from './logic';

const base = { amount: 1000, rate: 3, years: 10 };

describe('projectInflation', () => {
  it('matches hand-worked compound figures', () => {
    // 1.03^10 = 1.343916379...
    const result = projectInflation(base);
    expect(result.futureCost).toBeCloseTo(1343.92, 2);
    expect(result.realValue).toBeCloseTo(744.09, 2);
    expect(result.powerLost).toBeCloseTo(0.255906, 5);
    expect(result.cumulative).toBeCloseTo(0.343916, 5);
  });

  it('gives a year-by-year table that ends on the headline figure', () => {
    const { rows, futureCost } = projectInflation(base);
    expect(rows).toHaveLength(10);
    expect(rows[0]?.cost).toBeCloseTo(1030, 9);
    expect(rows[9]?.cost).toBeCloseTo(futureCost, 9);
  });

  it('handles zero inflation and deflation', () => {
    expect(projectInflation({ ...base, rate: 0 }).futureCost).toBe(1000);
    const deflation = projectInflation({ ...base, rate: -2, years: 1 });
    expect(deflation.futureCost).toBeCloseTo(980, 9);
    expect(deflation.powerLost).toBeLessThan(0);
  });

  it('uses the exact period for part years but tabulates whole years', () => {
    const result = projectInflation({ amount: 100, rate: 10, years: 2.5 });
    expect(result.futureCost).toBeCloseTo(100 * 1.1 ** 2.5, 9);
    expect(result.rows).toHaveLength(2);
  });

  it('copes with the boundaries of its range', () => {
    const big = projectInflation({ amount: 1e15, rate: 100, years: 10 });
    expect(big.futureCost).toBe(1.024e18);
    expect(projectInflation({ amount: 0.01, rate: 3, years: 100 }).rows).toHaveLength(100);
  });

  it.each([
    [{ ...base, amount: 0 }, 'Enter an amount greater than zero.'],
    [{ ...base, amount: Number.NaN }, 'Enter an amount greater than zero.'],
    [{ ...base, amount: 1e16 }, 'That amount is too large to project.'],
    [{ ...base, rate: Number.NaN }, 'Enter an inflation rate.'],
    [{ ...base, rate: -100 }, 'Prices cannot fall by 100% or more in a year.'],
    [{ ...base, rate: 1001 }, 'Enter an inflation rate of 1,000% a year or less.'],
    [{ ...base, years: 0 }, 'Enter a number of years greater than zero.'],
    [{ ...base, years: 101 }, 'Enter 100 years or fewer.'],
    [{ amount: 1e15, rate: 1000, years: 100 }, 'That amount is too large to project.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => projectInflation(inputs)).toThrow(message);
  });
});

describe('inflationReadout', () => {
  it('leads with the future cost and a plain summary', () => {
    const readout = inflationReadout(base);
    expect(readout.summary?.text).toBe('What 1,000.00 buys today would cost 1,343.92 in 10 years.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '1,343.92',
      '744.09',
      '25.59%',
      '34.39%',
    ]);
  });

  it('says gained rather than lost under deflation', () => {
    const [stats] = inflationReadout({ ...base, rate: -1 }).sections;
    expect(stats?.kind === 'stats' && stats.stats[2]?.label).toBe('Purchasing power gained');
  });

  it('notes a part-year period', () => {
    const kinds = inflationReadout({ ...base, years: 1.5 }).sections.map((part) => part.kind);
    expect(kinds).toContain('note');
  });
});

describe('projectInflation under deep deflation', () => {
  it('refuses a real value too large to show as money', () => {
    expect(() => projectInflation({ amount: 1000, rate: -99, years: 100 })).toThrow(
      'That amount is too large to project.',
    );
    expect(() => projectInflation({ amount: 1000, rate: -99.99, years: 100 })).toThrow(
      'That amount is too large to project.',
    );
  });

  it('still projects ordinary deflation', () => {
    // 0.98^5 = 0.9039207968
    const result = projectInflation({ amount: 100, rate: -2, years: 5 });
    expect(result.futureCost).toBeCloseTo(90.39208, 5);
    expect(result.realValue).toBeCloseTo(110.62916, 5);
  });
});
