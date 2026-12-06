import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, doubling } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('doubling', () => {
  it('gives 72 ÷ rate and the exact logarithmic answer', () => {
    const result = doubling(input());
    expect(result.estimate).toBe(9);
    expect(result.exact).toBeCloseTo(9.006468342000588, 12);
    expect(result.rule70).toBeCloseTo(8.75, 12);
    expect(result.rule69).toBeCloseTo(8.6625, 12);
  });

  it('follows the compounding choice for the exact answer only', () => {
    const daily = doubling(input({ annualRate: 6, compounding: 'daily' }));
    expect(daily.exact).toBeCloseTo(11.553402500006305, 10);
    expect(daily.estimate).toBe(12);
    expect(doubling(input({ annualRate: 6, compounding: 'continuous' })).exact).toBeCloseTo(
      11.552453009332423,
      12,
    );
    expect(doubling(input({ annualRate: 12, compounding: 'monthly' })).exact).toBeCloseTo(
      Math.LN2 / (12 * Math.log(1.01)),
      12,
    );
  });

  it('shows how far off the rule is at a high rate', () => {
    const result = doubling(input({ annualRate: 50 }));
    expect(result.exact).toBeCloseTo(1.7095112913514547, 12);
    expect(result.estimate).toBeCloseTo(1.44, 12);
    expect(doubling(input({ annualRate: 100 })).exact).toBeCloseTo(1, 12);
  });

  it('refuses a rate of zero, below or too high', () => {
    expect(() => doubling(input({ annualRate: 0 }))).toThrow(
      'Enter a rate greater than zero. At 0% money never doubles.',
    );
    expect(() => doubling(input({ annualRate: -3 }))).toThrow('Enter a rate greater than zero.');
    expect(() => doubling(input({ annualRate: Number.NaN }))).toThrow(
      'Enter a rate greater than zero.',
    );
    expect(() => doubling(input({ annualRate: 1000.5 }))).toThrow(
      'Enter a rate of 1,000% a year or less.',
    );
  });

  it('refuses a rate too small to show, which overflowed to blank years', () => {
    expect(() => doubling(input({ annualRate: 1e-310 }))).toThrow(
      'Enter a rate of at least 0.0001% a year.',
    );
    expect(() => doubling(input({ annualRate: 0.00009 }))).toThrow(
      'Enter a rate of at least 0.0001% a year.',
    );
    expect(doubling(input({ annualRate: 0.0001 })).estimate).toBeCloseTo(720_000, 6);
  });

  it('copes with a tiny rate', () => {
    const result = doubling(input({ annualRate: 0.0001 }));
    expect(result.exact).toBeCloseTo(Math.LN2 / Math.log1p(0.000001), 6);
  });
});

describe('calculate', () => {
  it('leads with the estimate, the exact time and the error', () => {
    const readout = calculate(input());
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '9 years',
      '9.01 years',
      '-0.006 years (-0.07%)',
    ]);
    expect(stats?.kind === 'stats' && stats.stats[1]?.hint).toBe('About 9 years 0 months');
    const working = readout.sections.find((part) => part.kind === 'code');
    expect(working?.kind === 'code' && working.text).toBe('72 ÷ 8 = 9\nln 2 ÷ ln(1 + 8%) = 9.0065');
  });

  it('warns outside the range where the rule works', () => {
    const warns = (annualRate: number) =>
      calculate(input({ annualRate })).sections.some((part) => part.kind === 'note');
    expect(warns(8)).toBe(false);
    expect(warns(1)).toBe(true);
    expect(warns(40)).toBe(true);
  });
});
