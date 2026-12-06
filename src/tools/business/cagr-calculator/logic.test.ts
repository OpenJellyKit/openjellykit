import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { cagr, calculate } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('cagr', () => {
  it('matches (end / start)^(1 / years) − 1', () => {
    expect(cagr(input()).rate).toBeCloseTo(0.14289655141156077, 12);
    expect(cagr(input({ endValue: 20_000 })).rate).toBeCloseTo(0.1486983549970351, 12);
  });

  it('takes a period in months', () => {
    const result = cagr(
      input({ startValue: 100, endValue: 150, period: 18, periodUnit: 'months' }),
    );
    expect(result.years).toBe(1.5);
    expect(result.rate).toBeCloseTo(0.3103706971044482, 12);
  });

  it('handles losses, no change and a total loss', () => {
    expect(cagr(input({ startValue: 100, endValue: 50, period: 2 })).rate).toBeCloseTo(
      -0.2928932188134524,
      12,
    );
    expect(cagr(input({ endValue: 10_000 })).rate).toBe(0);
    expect(cagr(input({ endValue: 0 })).rate).toBe(-1);
  });

  it('keeps precision for tiny growth', () => {
    expect(cagr(input({ startValue: 1, endValue: 1 + 1e-12, period: 1 })).rate).toBeCloseTo(
      1e-12,
      15,
    );
  });

  it('refuses bad input with the message a person sees', () => {
    expect(() => cagr(input({ startValue: 0 }))).toThrow(
      'Enter a starting value greater than zero.',
    );
    expect(() => cagr(input({ startValue: -1 }))).toThrow(
      'Enter a starting value greater than zero.',
    );
    expect(() => cagr(input({ endValue: -1 }))).toThrow('The ending value cannot be negative.');
    expect(() => cagr(input({ period: 0 }))).toThrow('Enter a period longer than zero.');
    expect(() => cagr(input({ period: 1201, periodUnit: 'months' }))).toThrow(
      'Enter a period of 100 years or less.',
    );
    expect(() =>
      cagr(input({ startValue: 1e-300, endValue: 1e300, period: 1, periodUnit: 'months' })),
    ).toThrow('too large');
  });
});

describe('calculate', () => {
  it('leads with the rate and shows the working and a steady path', () => {
    const readout = calculate(input());
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '14.2897%',
      '+95%',
      '1.95×',
    ]);
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(6);
    expect(table?.kind === 'table' && table.rows[3]).toEqual(['3', '14,928.66']);
    expect(table?.kind === 'table' && table.rows[5]).toEqual(['5', '19,500.00']);
  });

  it('warns about a total loss and about periods under a year', () => {
    expect(calculate(input({ endValue: 0 })).sections).toContainEqual(
      expect.objectContaining({ kind: 'note', tone: 'warn' }),
    );
    const short = calculate(input({ period: 6, periodUnit: 'months' }));
    expect(short.sections).toContainEqual(expect.objectContaining({ kind: 'note', tone: 'info' }));
    expect(short.sections.some((part) => part.kind === 'table')).toBe(false);
  });
});
