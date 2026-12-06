import { describe, expect, it } from 'vitest';
import { convertPay, payReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  amount: 25,
  period: 'hour',
  hoursPerDay: 8,
  daysPerWeek: 5,
  weeksPerYear: 52,
};

describe('convertPay', () => {
  it('converts an hourly wage on a standard full-time week', () => {
    // 25 × 8 × 5 × 52 = 52,000
    const pay = convertPay(base);
    expect(pay).toEqual({ hour: 25, day: 200, week: 1000, month: 52_000 / 12, year: 52_000 });
  });

  it('converts from each period and back again', () => {
    const reference = convertPay(base);
    for (const period of ['hour', 'day', 'week', 'month', 'year'] as const) {
      const pay = convertPay({ ...base, period, amount: reference[period] });
      expect(pay.year).toBeCloseTo(52_000, 6);
      expect(pay.hour).toBeCloseTo(25, 9);
    }
  });

  it('respects part-time hours and unpaid weeks', () => {
    const pay = convertPay({
      ...base,
      period: 'year',
      amount: 30_000,
      hoursPerDay: 6,
      daysPerWeek: 3,
      weeksPerYear: 48,
    });
    expect(pay.hour).toBeCloseTo(30_000 / 864, 12);
    expect(pay.week).toBe(625);
    expect(pay.month).toBe(2500);
  });

  it('handles zero and very large pay', () => {
    expect(convertPay({ ...base, amount: 0 }).year).toBe(0);
    expect(convertPay({ ...base, period: 'year', amount: 1e15 }).month).toBeCloseTo(1e15 / 12, 0);
  });

  it.each([
    [{ ...base, amount: -1 }, 'Enter pay of zero or more.'],
    [{ ...base, amount: Number.NaN }, 'Enter pay of zero or more.'],
    [{ ...base, amount: 2e15 }, 'That amount is too large to convert.'],
    [{ ...base, hoursPerDay: 0 }, 'Enter between 0.5 and 24 hours a day.'],
    [{ ...base, daysPerWeek: 8 }, 'Enter between 0.5 and 7 days a week.'],
    [{ ...base, weeksPerYear: 53 }, 'Enter between 1 and 52 paid weeks a year.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => convertPay(inputs)).toThrow(message);
  });
});

describe('payReadout', () => {
  it('lists every period, largest first', () => {
    const readout = payReadout(base);
    expect(readout.summary?.text).toBe('52,000.00 a year is 25.00 an hour.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '52,000.00',
      '4,333.33',
      '1,000.00',
      '200.00',
      '25.00',
    ]);
  });
});
