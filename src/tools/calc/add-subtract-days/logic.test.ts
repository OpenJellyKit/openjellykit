import { describe, expect, it } from 'vitest';
import { formatDate } from '@/engines/calendar-date';
import { calculate, shiftDate } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  start: '2026-03-14',
  direction: 'add',
  amount: 30,
  unit: 'days',
  weekend: 'sat-sun',
};
const shift = (patch: Partial<Inputs>) => formatDate(shiftDate({ ...base, ...patch }).result);

describe('shiftDate', () => {
  it('adds and subtracts days and weeks', () => {
    expect(shift({})).toBe('2026-04-13');
    expect(shift({ direction: 'subtract' })).toBe('2026-02-12');
    expect(shift({ amount: 0 })).toBe('2026-03-14');
    expect(shift({ amount: 2, unit: 'weeks' })).toBe('2026-03-28');
    expect(shift({ start: '2024-02-28', amount: 1 })).toBe('2024-02-29');
    expect(shift({ start: '2026-12-31', amount: 1 })).toBe('2027-01-01');
    expect(shift({ amount: 1000 })).toBe('2028-12-08');
  });

  it('adds months and years, clamping to the month end', () => {
    expect(shift({ start: '2026-01-31', amount: 1, unit: 'months' })).toBe('2026-02-28');
    expect(shiftDate({ ...base, start: '2026-01-31', amount: 1, unit: 'months' }).clamped).toBe(
      true,
    );
    expect(shiftDate({ ...base, amount: 1, unit: 'months' }).clamped).toBe(false);
    expect(shift({ start: '2026-03-31', amount: 1, unit: 'months', direction: 'subtract' })).toBe(
      '2026-02-28',
    );
    expect(shift({ start: '2024-02-29', amount: 1, unit: 'years' })).toBe('2025-02-28');
    expect(shift({ amount: 18, unit: 'months' })).toBe('2027-09-14');
  });

  it('skips the weekend for business days', () => {
    expect(shift({ start: '2026-03-13', amount: 1, unit: 'business-days' })).toBe('2026-03-16');
    expect(shift({ start: '2026-03-14', amount: 10, unit: 'business-days' })).toBe('2026-03-27');
    expect(
      shift({ start: '2026-03-16', amount: 1, unit: 'business-days', direction: 'subtract' }),
    ).toBe('2026-03-13');
    expect(
      shift({ start: '2026-03-12', amount: 1, unit: 'business-days', weekend: 'fri-sat' }),
    ).toBe('2026-03-15');
  });

  it('refuses what it cannot do', () => {
    expect(() => shift({ amount: 1.5 })).toThrow('Enter a whole number of units.');
    expect(() => shift({ amount: Number.NaN })).toThrow('Enter a whole number of units.');
    expect(() => shift({ amount: -1 })).toThrow('Enter a whole number of units.');
    expect(() => shift({ start: '9999-12-01', amount: 1, unit: 'months' })).toThrow(
      'Use a year from 1 to 9999.',
    );
    expect(() => shift({ amount: 3_652_059 })).toThrow('Use a year from 1 to 9999.');
    expect(() => shift({ amount: 200_000, unit: 'business-days' })).toThrow(
      'Use at most 100,000 working days.',
    );
    expect(() => shift({ start: '14.03.2026' })).toThrow('is not a date this tool can read');
  });
});

describe('calculate', () => {
  it('writes the answer as a sentence', () => {
    const readout = calculate(base, 'en-US');
    expect(readout.summary?.text).toBe(
      '30 days after Saturday, March 14, 2026 is Monday, April 13, 2026.',
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '2026-04-13',
      'Monday',
      '30',
    ]);
  });

  it('explains clamping and business days', () => {
    const clamped = calculate({ ...base, start: '2026-01-31', amount: 1, unit: 'months' }, 'en');
    expect(clamped.summary?.text).toContain('1 month after');
    expect(clamped.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The target month has no day 31, so its last day is used instead.',
    });
    const business = calculate({ ...base, amount: 1, unit: 'business-days' }, 'en-US');
    expect(business.summary?.text).toBe(
      '1 business day after Saturday, March 14, 2026 is Monday, March 16, 2026.',
    );
    expect(business.sections.some((section) => section.kind === 'note')).toBe(true);
  });

  it('describes the result date', () => {
    const readout = calculate({ ...base, amount: 0 }, 'en-US');
    const details = readout.sections.at(-1);
    expect(details?.kind === 'rows' && details.rows.map((row) => row.value)).toEqual([
      'Saturday, March 14, 2026',
      '2026-W11-6',
      '73 of 365',
    ]);
  });
});
