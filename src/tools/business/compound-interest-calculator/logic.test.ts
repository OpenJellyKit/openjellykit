import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { calculate, compoundInterest } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('compoundInterest', () => {
  it('matches 10,000 at 5% compounded yearly for 10 years', () => {
    const result = compoundInterest(
      input({ principal: 10_000, contribution: 0, annualRate: 5, compounding: 'annually' }),
    );
    expect(result.balance).toBeCloseTo(16288.95, 2);
  });

  it('honours every compounding frequency', () => {
    const at = (compounding: Inputs['compounding']) =>
      compoundInterest(
        input({ principal: 1000, contribution: 0, annualRate: 12, years: 1, compounding }),
      ).balance;
    expect(at('annually')).toBeCloseTo(1120, 8);
    expect(at('semiannually')).toBeCloseTo(1123.6, 8);
    expect(at('quarterly')).toBeCloseTo(1125.50881, 5);
    expect(at('monthly')).toBeCloseTo(1126.825030131969, 8);
    expect(at('daily')).toBeCloseTo(1127.4746, 3);
  });

  it('values monthly and yearly deposits, at the start or end', () => {
    const monthly = compoundInterest(
      input({ principal: 0, contribution: 100, annualRate: 6, years: 10 }),
    );
    expect(monthly.balance).toBeCloseTo(16387.93, 2);
    const yearly = compoundInterest(
      input({
        principal: 0,
        contribution: 1000,
        contributionFrequency: 'yearly',
        compounding: 'annually',
        annualRate: 10,
        years: 3,
        timing: 'start',
      }),
    );
    // 1000·1.1³ + 1000·1.1² + 1000·1.1
    expect(yearly.balance).toBeCloseTo(3641, 8);
  });

  it('refuses impossible input with the message a person sees', () => {
    expect(() => compoundInterest(input({ principal: -1 }))).toThrow('Amounts cannot be negative.');
    expect(() => compoundInterest(input({ contribution: Number.NaN }))).toThrow(ToolError);
    expect(() => compoundInterest(input({ annualRate: -0.1 }))).toThrow(
      'The interest rate cannot be negative.',
    );
    expect(() => compoundInterest(input({ annualRate: 100.1 }))).toThrow(
      'Enter an interest rate of 100% a year or less.',
    );
    expect(() => compoundInterest(input({ years: -1 }))).toThrow('The time cannot be negative.');
    expect(() => compoundInterest(input({ years: 101 }))).toThrow(
      'Enter a time of 100 years or less.',
    );
  });

  it('stays finite at the largest amounts the form allows', () => {
    const result = compoundInterest(
      input({
        principal: 1e12,
        contribution: 1e9,
        annualRate: 100,
        years: 100,
        compounding: 'daily',
      }),
    );
    expect(Number.isFinite(result.balance)).toBe(true);
  });
});

describe('calculate', () => {
  it('leads with the balance, deposits and interest', () => {
    const readout = calculate(
      input({ principal: 1000, contribution: 100, annualRate: 0, years: 1 }),
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '2,200.00',
      '2,200.00',
      '0.00',
    ]);
  });

  it('marks a part year in the table', () => {
    const readout = calculate(input({ years: 1.5 }));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toEqual(['1', '2 (6 mo)']);
  });

  it('explains an empty plan instead of showing zeros', () => {
    const readout = calculate(input({ principal: 0, contribution: 0 }));
    expect(readout.sections[0]).toMatchObject({ kind: 'note' });
  });

  it('skips the table for a term of zero', () => {
    const readout = calculate(input({ years: 0 }));
    expect(readout.sections.some((section) => section.kind === 'table')).toBe(false);
  });

  it('asks for a time, not a deposit, when only the time is missing', () => {
    const readout = calculate(input({ principal: 0, contribution: 100, years: 0 }));
    expect(readout.sections[0]).toMatchObject({
      kind: 'note',
      text: 'Enter a starting amount or a regular deposit, and a time, to see it grow.',
    });
  });
});
