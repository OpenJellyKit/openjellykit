import { describe, expect, it } from 'vitest';
import { freelanceRate, freelanceReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  income: 60_000,
  expenses: 8000,
  taxRate: 25,
  weeksOff: 6,
  daysPerWeek: 5,
  hoursPerDay: 8,
  billable: 65,
};

describe('freelanceRate', () => {
  it('matches hand-worked figures', () => {
    // 60,000 / 0.75 = 80,000 profit; + 8,000 = 88,000 revenue.
    // 46 weeks × 5 days × 8 hours × 65% = 1,196 billable hours; 88,000 / 1,196 = 73.58.
    const result = freelanceRate(base);
    expect(result.profit).toBe(80_000);
    expect(result.tax).toBe(20_000);
    expect(result.revenue).toBe(88_000);
    expect(result.billableHours).toBeCloseTo(1196, 9);
    expect(result.billableDays).toBeCloseTo(149.5, 9);
    expect(result.hourly).toBeCloseTo(73.5786, 4);
    expect(result.daily).toBeCloseTo(588.6288, 4);
    expect(result.weekly).toBeCloseTo(2943.1438, 4);
  });

  it('earns back the goal: revenue less expenses less tax is the income', () => {
    for (const taxRate of [0, 12.5, 40, 95]) {
      const result = freelanceRate({ ...base, taxRate });
      const kept = result.hourly * result.billableHours - base.expenses;
      expect(kept * (1 - taxRate / 100)).toBeCloseTo(base.income, 6);
    }
  });

  it('covers expenses alone and handles full billing', () => {
    const result = freelanceRate({ ...base, income: 0, billable: 100, weeksOff: 0 });
    expect(result.hourly).toBeCloseTo(8000 / 2080, 12);
  });

  it('handles the extremes of its range', () => {
    const tiny = freelanceRate({
      ...base,
      weeksOff: 51,
      daysPerWeek: 0.5,
      hoursPerDay: 0.5,
      billable: 1,
    });
    expect(tiny.billableHours).toBeCloseTo(0.0025, 12);
    expect(Number.isFinite(freelanceRate({ ...base, income: 1e15, taxRate: 95 }).hourly)).toBe(
      true,
    );
  });

  it.each([
    [{ ...base, income: -1 }, 'Enter an income goal of zero or more.'],
    [{ ...base, income: Number.NaN }, 'Enter an income goal of zero or more.'],
    [{ ...base, expenses: -1 }, 'Enter expenses of zero or more.'],
    [{ ...base, income: 2e15 }, 'Those amounts are too large to calculate.'],
    [{ ...base, income: 0, expenses: 0 }, 'Enter an income goal or expenses to cover.'],
    [{ ...base, taxRate: 96 }, 'Enter a tax rate from 0 to 95%.'],
    [{ ...base, weeksOff: 52 }, 'Enter between 0 and 51 weeks off.'],
    [{ ...base, daysPerWeek: 0 }, 'Enter between 0.5 and 7 working days a week.'],
    [{ ...base, hoursPerDay: 25 }, 'Enter between 0.5 and 24 working hours a day.'],
    [{ ...base, billable: 0 }, 'Enter a billable share above 0% and up to 100%.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => freelanceRate(inputs)).toThrow(message);
  });
});

describe('freelanceReadout', () => {
  it('leads with the hourly and day rates', () => {
    const readout = freelanceReadout(base);
    expect(readout.summary?.text).toBe(
      'Charge at least 73.58 an hour, or 588.63 a day, to reach your goal.',
    );
    const [, rows] = readout.sections;
    expect(rows?.kind === 'rows' && rows.rows[3]?.value).toBe('1,196 hours');
  });
});
