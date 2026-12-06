import { describe, expect, it } from 'vitest';
import { projectRevenue, revenueReadout } from './logic';

const base = { price: 49, units: 200, growth: 5, months: 12 };

describe('projectRevenue', () => {
  it('matches the geometric series total', () => {
    // 9,800 × (1.05^12 − 1) / 0.05 = 155,987.84
    const result = projectRevenue(base);
    expect(result.first).toBe(9800);
    expect(result.total).toBeCloseTo((9800 * (1.05 ** 12 - 1)) / 0.05, 6);
    expect(result.total).toBeCloseTo(155_987.84, 2);
    expect(result.last).toBeCloseTo(9800 * 1.05 ** 11, 6);
  });

  it('is simply price × units × months with no growth', () => {
    const result = projectRevenue({ ...base, growth: 0 });
    expect(result.total).toBe(117_600);
    expect(result.months.every((row) => row.units === 200)).toBe(true);
  });

  it('models a decline and keeps the running total in step', () => {
    const result = projectRevenue({ ...base, growth: -10, months: 3 });
    const revenues = result.months.map((row) => row.revenue);
    [9800, 8820, 7938].forEach((expected, index) => {
      expect(revenues[index]).toBeCloseTo(expected, 6);
    });
    expect(result.months.at(-1)?.cumulative).toBeCloseTo(26_558, 6);
  });

  it('handles one month, ten years and zero price', () => {
    expect(projectRevenue({ ...base, months: 1 }).months).toHaveLength(1);
    expect(projectRevenue({ ...base, months: 120 }).months).toHaveLength(120);
    expect(projectRevenue({ ...base, price: 0 }).total).toBe(0);
  });

  it.each([
    [{ ...base, price: -1 }, 'Enter a price of zero or more.'],
    [{ ...base, units: Number.NaN }, 'Enter units of zero or more.'],
    [{ ...base, units: 2e15 }, 'Those amounts are too large to project.'],
    [{ ...base, growth: -100 }, 'Enter a growth rate above -100%'],
    [{ ...base, growth: 1001 }, 'Enter a growth rate above -100%'],
    [{ ...base, months: 0 }, 'Enter a whole number of months from 1 to 120.'],
    [{ ...base, months: 1.5 }, 'Enter a whole number of months from 1 to 120.'],
    [{ ...base, months: 121 }, 'Enter a whole number of months from 1 to 120.'],
    [{ ...base, growth: 1000, months: 120 }, 'Those amounts are too large to project.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => projectRevenue(inputs)).toThrow(message);
  });
});

describe('revenueReadout', () => {
  it('summarises and tabulates every month', () => {
    const readout = revenueReadout(base);
    expect(readout.summary?.text).toBe('Projected revenue of 155,987.84 over 12 months.');
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.rows[1]).toEqual([
      '2',
      '210',
      '10,290.00',
      '20,090.00',
    ]);
  });

  it('uses the singular for one month and drops the fraction note without growth', () => {
    const readout = revenueReadout({ ...base, months: 1, growth: 0 });
    expect(readout.summary?.text).toBe('Projected revenue of 9,800.00 over 1 month.');
    expect(readout.sections.some((part) => part.kind === 'note')).toBe(false);
  });
});
