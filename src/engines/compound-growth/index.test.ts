import { describe, expect, it } from 'vitest';
import {
  balanceAfter,
  contributionToReach,
  doublingYears,
  periodsToReach,
  projectGrowth,
  ratePerPeriod,
  type GrowthPlan,
} from './index';

const plan = (over: Partial<GrowthPlan> = {}): GrowthPlan => ({
  principal: 0,
  annualRate: 0,
  compoundsPerYear: 12,
  contribution: 0,
  contributionsPerYear: 12,
  timing: 'end',
  ...over,
});

describe('ratePerPeriod', () => {
  it('is the nominal rate divided when compounding matches the period', () => {
    expect(ratePerPeriod(6, 12, 12)).toBeCloseTo(0.005, 15);
  });
  it('converts annual compounding to an equivalent monthly rate', () => {
    expect(ratePerPeriod(6, 1, 12)).toBeCloseTo(0.004867550565343048, 15);
  });
  it('is zero at zero', () => {
    expect(ratePerPeriod(0, 365, 12)).toBe(0);
  });
});

describe('projectGrowth', () => {
  it('matches 10,000 at 5% compounded yearly for 10 years', () => {
    const result = projectGrowth(
      plan({ principal: 10_000, annualRate: 5, compoundsPerYear: 1, contributionsPerYear: 1 }),
      10,
    );
    expect(result.balance).toBeCloseTo(16288.94626777442, 8);
    expect(result.interest).toBeCloseTo(6288.94626777442, 8);
    expect(result.years).toHaveLength(10);
  });

  it('matches monthly compounding', () => {
    const result = projectGrowth(plan({ principal: 1000, annualRate: 6 }), 10);
    expect(result.balance).toBeCloseTo(1819.3967340322902, 8);
  });

  it('values an ordinary annuity and an annuity due', () => {
    const end = projectGrowth(plan({ contribution: 100, annualRate: 6 }), 10);
    expect(end.balance).toBeCloseTo(16387.9346806458, 6);
    const start = projectGrowth(plan({ contribution: 5000, annualRate: 12, timing: 'start' }), 10);
    expect(start.balance).toBeCloseTo(1161695.3817597027, 4);
    expect(start.deposited).toBe(600_000);
  });

  it('uses the equivalent rate when deposits are more frequent than compounding', () => {
    const result = projectGrowth(
      plan({ contribution: 100, annualRate: 6, compoundsPerYear: 1 }),
      10,
    );
    expect(result.balance).toBeCloseTo(16247.344242783838, 6);
  });

  it('reports the effective annual rate', () => {
    expect(projectGrowth(plan({ annualRate: 12 }), 1).effectiveAnnualRate).toBeCloseTo(
      0.12682503013196977,
      12,
    );
    expect(
      projectGrowth(plan({ annualRate: 5, compoundsPerYear: 365 }), 1).effectiveAnnualRate,
    ).toBeCloseTo(0.05126749646744733, 12);
  });

  it('builds rows that add up, with a part year last', () => {
    const result = projectGrowth(plan({ principal: 500, contribution: 50, annualRate: 7 }), 2.5);
    expect(result.periods).toBe(30);
    expect(result.years.map((row) => row.periods)).toEqual([12, 24, 30]);
    const interest = result.years.reduce((sum, row) => sum + row.interest, 0);
    expect(interest).toBeCloseTo(result.interest, 8);
    expect(result.years.at(-1)?.balance).toBeCloseTo(result.balance, 8);
  });

  it('handles zero rate, zero years and nothing at all', () => {
    expect(projectGrowth(plan({ principal: 100, contribution: 10 }), 1).balance).toBe(220);
    const none = projectGrowth(plan({ principal: 100 }), 0);
    expect(none.balance).toBe(100);
    expect(none.years).toEqual([]);
    expect(projectGrowth(plan(), 5).balance).toBe(0);
  });

  it('refuses bad input with a readable message', () => {
    expect(() => projectGrowth(plan({ principal: -1 }), 1)).toThrow(
      'Amounts, rates and periods cannot be negative.',
    );
    expect(() => projectGrowth(plan({ annualRate: Number.NaN }), 1)).toThrow(
      'Every figure must be a number.',
    );
    expect(() => projectGrowth(plan({ compoundsPerYear: 0 }), 1)).toThrow(
      'Compounding and deposits must happen at least once a year.',
    );
    expect(() => projectGrowth(plan({ principal: 1e308, annualRate: 900 }), 100)).toThrow(
      'Those figures are too large to calculate.',
    );
  });
});

describe('periodsToReach', () => {
  it('finds the month a savings plan crosses its target', () => {
    const p = plan({ principal: 2000, contribution: 300, annualRate: 4 });
    expect(periodsToReach(p, 20_000)).toBe(54);
    expect(balanceAfter(p, 53)).toBeLessThan(20_000);
    expect(balanceAfter(p, 54)).toBeGreaterThanOrEqual(20_000);
  });
  it('lands exactly on a whole number without overshooting', () => {
    expect(periodsToReach(plan({ contribution: 100 }), 1200)).toBe(12);
    expect(periodsToReach(plan({ contribution: 100 }), 1200.01)).toBe(13);
  });
  it('returns zero when the principal is already enough, Infinity when it never will be', () => {
    expect(periodsToReach(plan({ principal: 50 }), 50)).toBe(0);
    expect(periodsToReach(plan({ principal: 10 }), 50)).toBe(Infinity);
  });
  it('grows by interest alone', () => {
    const months = periodsToReach(plan({ principal: 1000, annualRate: 12 }), 2000);
    expect(months).toBe(70);
  });
});

describe('contributionToReach', () => {
  it('matches the sinking-fund formula', () => {
    const rest = {
      principal: 2000,
      annualRate: 4,
      compoundsPerYear: 12,
      contributionsPerYear: 12,
      timing: 'end' as const,
    };
    expect(contributionToReach(rest, 20_000, 60)).toBeCloseTo(264.83073032812086, 8);
  });
  it('is the shortfall divided at 0%, and zero when already met', () => {
    const base = { principal: 100, annualRate: 0, compoundsPerYear: 12, contributionsPerYear: 12 };
    expect(contributionToReach({ ...base, timing: 'end' }, 1300, 12)).toBe(100);
    expect(contributionToReach({ ...base, timing: 'end' }, 50, 12)).toBe(0);
  });
  it('asks for less when deposits are made at the start', () => {
    const base = { principal: 0, annualRate: 6, compoundsPerYear: 12, contributionsPerYear: 12 };
    const end = contributionToReach({ ...base, timing: 'end' }, 10_000, 24);
    const start = contributionToReach({ ...base, timing: 'start' }, 10_000, 24);
    expect(start).toBeCloseTo(end / 1.005, 10);
  });
});

describe('doublingYears', () => {
  it('matches ln 2 over ln(1 + r)', () => {
    expect(doublingYears(7.2, 1)).toBeCloseTo(9.969602105373934, 12);
    expect(doublingYears(8, 12)).toBeCloseTo(8.693188905893134, 12);
    expect(doublingYears(7, 'continuous')).toBeCloseTo(9.902102579427789, 12);
    expect(doublingYears(100, 1)).toBeCloseTo(1, 12);
  });
  it('never doubles at zero and refuses a negative rate', () => {
    expect(doublingYears(0, 1)).toBe(Infinity);
    expect(() => doublingYears(-1, 1)).toThrow('cannot be negative');
  });
});
