import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, formatMonths, planSavings } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('planSavings: deposit needed', () => {
  it('matches the sinking-fund formula', () => {
    const plan = planSavings(input());
    expect(plan.kind).toBe('deposit');
    if (plan.kind !== 'deposit') return;
    expect(plan.monthlyDeposit).toBeCloseTo(264.83073032812086, 8);
    expect(plan.months).toBe(60);
    expect(plan.growth.balance).toBeCloseTo(20_000, 6);
  });

  it('divides the shortfall evenly at 0%', () => {
    const plan = planSavings(input({ annualRate: 0, current: 0, goal: 1200, years: 1 }));
    expect(plan.kind === 'deposit' && plan.monthlyDeposit).toBe(100);
  });

  it('needs nothing when interest alone gets there, and says so', () => {
    const readout = calculate(input({ current: 10_000, goal: 10_100, annualRate: 5, years: 1 }));
    expect(readout.sections.some((part) => part.kind === 'note')).toBe(true);
  });
});

describe('planSavings: time needed', () => {
  it('finds the month the goal is crossed', () => {
    const plan = planSavings(input({ solveFor: 'time' }));
    expect(plan.kind === 'time' && plan.months).toBe(54);
    if (plan.kind === 'time') expect(plan.growth.balance).toBeGreaterThanOrEqual(20_000);
  });

  it('counts exactly at 0%', () => {
    const plan = planSavings(
      input({ solveFor: 'time', annualRate: 0, current: 0, goal: 1200, monthlyDeposit: 100 }),
    );
    expect(plan.kind === 'time' && plan.months).toBe(12);
  });

  it('refuses a goal that is never reached or too far away', () => {
    expect(() =>
      planSavings(input({ solveFor: 'time', annualRate: 0, monthlyDeposit: 0 })),
    ).toThrow('With these figures the balance never grows.');
    expect(() =>
      planSavings(input({ solveFor: 'time', current: 0, annualRate: 3, monthlyDeposit: 0 })),
    ).toThrow('the balance never grows');
    expect(() =>
      planSavings(input({ solveFor: 'time', goal: 1e9, annualRate: 0, monthlyDeposit: 1 })),
    ).toThrow('more than 100 years away');
  });
});

describe('validation and edges', () => {
  it('reports a goal already met', () => {
    expect(planSavings(input({ current: 20_000 })).kind).toBe('reached');
    expect(calculate(input({ current: 25_000 })).sections[0]).toMatchObject({
      kind: 'note',
      tone: 'ok',
    });
  });

  it('refuses bad input with the message a person sees', () => {
    expect(() => planSavings(input({ goal: 0 }))).toThrow(
      'Enter a savings goal greater than zero.',
    );
    expect(() => planSavings(input({ current: -5 }))).toThrow(
      'The amount saved so far cannot be negative.',
    );
    expect(() => planSavings(input({ annualRate: -1 }))).toThrow(
      'The interest rate cannot be negative.',
    );
    expect(() => planSavings(input({ annualRate: 101 }))).toThrow(
      'Enter an interest rate of 100% a year or less.',
    );
    expect(() => planSavings(input({ years: 0 }))).toThrow('Enter a time longer than zero.');
    expect(() => planSavings(input({ years: 101 }))).toThrow('Enter a time of 100 years or less.');
    expect(() => planSavings(input({ solveFor: 'time', monthlyDeposit: -1 }))).toThrow(
      'The monthly deposit cannot be negative.',
    );
  });

  it('copes with huge goals in the deposit mode', () => {
    const plan = planSavings(input({ goal: 1e15, years: 100 }));
    expect(plan.kind === 'deposit' && Number.isFinite(plan.monthlyDeposit)).toBe(true);
  });

  it('formats months as years and months', () => {
    expect(formatMonths(54)).toBe('4 years 6 months');
    expect(formatMonths(12)).toBe('1 year');
    expect(formatMonths(1)).toBe('1 month');
  });

  it('leads with the answer and a part-year row', () => {
    const readout = calculate(input({ solveFor: 'time' }));
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('4 years 6 months');
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.rows.at(-1)?.[0]).toBe('5 (6 mo)');
  });
});
