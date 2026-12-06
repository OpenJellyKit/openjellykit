import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, simpleInterest, termInYears } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('simpleInterest', () => {
  it('is principal × rate × time', () => {
    const result = simpleInterest(input());
    expect(result.years).toBe(1.5);
    expect(result.interest).toBeCloseTo(450, 10);
    expect(result.total).toBeCloseTo(5450, 10);
  });

  it('counts days against 365 or 360', () => {
    const actual = simpleInterest(
      input({ principal: 10_000, annualRate: 3.65, term: 100, termUnit: 'days' }),
    );
    expect(actual.interest).toBeCloseTo(100, 10);
    const banker = simpleInterest(
      input({ principal: 10_000, annualRate: 3.6, term: 90, termUnit: 'days', dayBasis: '360' }),
    );
    expect(banker.interest).toBeCloseTo(90, 10);
  });

  it('takes years directly', () => {
    expect(
      simpleInterest(input({ term: 3, termUnit: 'years', annualRate: 10, principal: 1000 }))
        .interest,
    ).toBeCloseTo(300, 10);
    expect(termInYears(6, 'months', 365)).toBe(0.5);
  });

  it('compares with yearly compounding', () => {
    const result = simpleInterest(
      input({ principal: 1000, annualRate: 10, term: 2, termUnit: 'years' }),
    );
    expect(result.compoundedYearly).toBeCloseTo(210, 10);
  });

  it('gives zero for a zero principal, rate or time', () => {
    expect(simpleInterest(input({ principal: 0 })).interest).toBe(0);
    expect(simpleInterest(input({ annualRate: 0 })).interest).toBe(0);
    expect(simpleInterest(input({ term: 0 })).total).toBe(5000);
  });

  it('refuses bad input with the message a person sees', () => {
    expect(() => simpleInterest(input({ principal: -1 }))).toThrow(
      'The principal cannot be negative.',
    );
    expect(() => simpleInterest(input({ annualRate: Number.NaN }))).toThrow(
      'The interest rate cannot be negative.',
    );
    expect(() => simpleInterest(input({ annualRate: 1001 }))).toThrow(
      'Enter an interest rate of 1,000% a year or less.',
    );
    expect(() => simpleInterest(input({ term: -2 }))).toThrow('The time cannot be negative.');
    expect(() => simpleInterest(input({ term: 1201, termUnit: 'months' }))).toThrow(
      'Enter a time of 100 years or less.',
    );
    expect(simpleInterest(input({ term: 1200, termUnit: 'months' })).years).toBe(100);
  });

  it('stays finite for very large principals', () => {
    const result = simpleInterest(
      input({ principal: 1e15, annualRate: 1000, term: 100, termUnit: 'years' }),
    );
    expect(result.interest).toBe(1e18);
  });
});

describe('calculate', () => {
  it('leads with interest and the final amount, and shows the working', () => {
    const readout = calculate(input());
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '450.00',
      '5,450.00',
    ]);
    const working = readout.sections.find((section) => section.kind === 'code');
    expect(working?.kind === 'code' && working.text).toBe('5,000.00 × 6% × 1.5 years = 450.00');
  });

  it('shows a daily figure only for a term in days', () => {
    const hasDaily = (over: Partial<Inputs>) =>
      calculate(input(over)).sections.some(
        (section) =>
          section.kind === 'rows' &&
          section.rows.some((row) => row.label.startsWith('Interest per day')),
      );
    expect(hasDaily({ termUnit: 'days' })).toBe(true);
    expect(hasDaily({ termUnit: 'months' })).toBe(false);
  });
});

describe('overflow', () => {
  it('refuses figures too large to calculate instead of showing blanks', () => {
    expect(() =>
      simpleInterest(input({ principal: 1e308, annualRate: 1000, term: 100, termUnit: 'years' })),
    ).toThrow('Those figures are too large to calculate.');
  });

  it('leaves out the compounded comparison when only that overflows', () => {
    const readout = calculate(
      input({ principal: 1e250, annualRate: 1000, term: 100, termUnit: 'years' }),
    );
    const text = JSON.stringify(readout);
    expect(text).not.toContain('–');
    expect(text).not.toContain('If it compounded yearly instead');
  });
});
