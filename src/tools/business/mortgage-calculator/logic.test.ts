import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { annuityPayment, balanceAfter, calculate, calculateMortgage, formatTerm } from './logic';
import { fields, type Inputs } from './options';

const input = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

describe('annuity arithmetic', () => {
  it('matches the standard payment formula', () => {
    expect(annuityPayment(320_000, 0.065 / 12, 360)).toBeCloseTo(2022.6176751774892, 8);
    expect(annuityPayment(1200, 0, 12)).toBe(100);
  });

  it('runs the balance down to exactly zero', () => {
    const rate = 0.065 / 12;
    expect(balanceAfter(320_000, rate, 360, 0)).toBeCloseTo(320_000, 6);
    expect(balanceAfter(320_000, rate, 360, 12)).toBeCloseTo(316423.27849932807, 6);
    expect(balanceAfter(320_000, rate, 360, 360)).toBe(0);
    expect(balanceAfter(1200, 0, 12, 6)).toBe(600);
  });

  it('does not overflow at a high rate over a long term', () => {
    const rate = 1 / 12;
    expect(Number.isFinite(annuityPayment(1e6, rate, 600))).toBe(true);
    expect(balanceAfter(1e6, rate, 600, 1)).toBeLessThanOrEqual(1e6);
  });
});

describe('calculateMortgage', () => {
  it('needs no PMI with 20% down', () => {
    const m = calculateMortgage(input());
    expect(m.loan).toBe(320_000);
    expect(m.payment).toBeCloseTo(2022.62, 2);
    expect(m.pmiMonths).toBe(0);
    expect(m.tax).toBe(400);
    expect(m.insurance).toBe(125);
    expect(m.totalInterest).toBeCloseTo(408142.3630638961, 4);
  });

  it('adds PMI until the balance reaches 78% of the price', () => {
    const m = calculateMortgage(input({ downPaymentPercent: 10 }));
    expect(m.loan).toBe(360_000);
    expect(m.payment).toBeCloseTo(2275.444884574675, 8);
    expect(m.pmi).toBe(150);
    expect(m.pmiMonths).toBe(109);
    expect(m.totalPmi).toBe(150 * 109);
    expect(m.years.reduce((sum, row) => sum + row.pmi, 0)).toBeCloseTo(m.totalPmi, 8);
  });

  it('takes the down payment as an amount', () => {
    const m = calculateMortgage(input({ downPaymentUnit: 'amount', downPaymentAmount: 100_000 }));
    expect(m.loan).toBe(300_000);
    expect(m.downPayment).toBe(100_000);
  });

  it('builds yearly rows that add up to the loan and interest', () => {
    const m = calculateMortgage(input({ years: 15, downPaymentPercent: 5, hoa: 50 }));
    expect(m.years).toHaveLength(15);
    const principal = m.years.reduce((sum, row) => sum + row.principal, 0);
    const interest = m.years.reduce((sum, row) => sum + row.interest, 0);
    expect(principal).toBeCloseTo(m.loan, 6);
    expect(interest).toBeCloseTo(m.totalInterest, 6);
    expect(m.years.at(-1)?.balance).toBe(0);
    expect(m.totalPaid).toBeCloseTo(
      m.payment * 180 + m.totalPmi + (m.tax + m.insurance + 50) * 180,
      6,
    );
  });

  it('handles an interest-free loan', () => {
    const m = calculateMortgage(input({ annualRate: 0, years: 10 }));
    expect(m.payment).toBeCloseTo(320_000 / 120, 10);
    expect(m.totalInterest).toBeCloseTo(0, 6);
  });

  it('refuses impossible input with the message a person sees', () => {
    expect(() => calculateMortgage(input({ homePrice: 0 }))).toThrow(
      'Enter a home price greater than zero.',
    );
    expect(() =>
      calculateMortgage(input({ downPaymentUnit: 'amount', downPaymentAmount: -1 })),
    ).toThrow('The down payment cannot be negative.');
    expect(() => calculateMortgage(input({ downPaymentPercent: 100 }))).toThrow(
      'there is nothing to borrow',
    );
    expect(() => calculateMortgage(input({ annualRate: -1 }))).toThrow(
      'The interest rate cannot be negative.',
    );
    expect(() => calculateMortgage(input({ annualRate: 101 }))).toThrow(
      'Enter an interest rate of 100% a year or less.',
    );
    expect(() => calculateMortgage(input({ years: 0.5 }))).toThrow(
      'Enter a term of at least one year.',
    );
    expect(() => calculateMortgage(input({ years: 51 }))).toThrow(
      'Enter a term of 50 years or less.',
    );
    expect(() => calculateMortgage(input({ propertyTax: -1 }))).toThrow(
      'Taxes, insurance and fees cannot be negative.',
    );
    expect(() => calculateMortgage(input({ hoa: Number.NaN }))).toThrow(
      'Taxes, insurance and fees cannot be negative.',
    );
    expect(() => calculateMortgage(input({ pmiRate: 11 }))).toThrow(
      'Enter a PMI rate of 10% a year or less.',
    );
    expect(() => calculateMortgage(input({ homePrice: 1e308, downPaymentPercent: 0 }))).toThrow(
      'Those amounts are too large to calculate.',
    );
  });
});

describe('calculate', () => {
  it('leads with the full monthly payment', () => {
    const readout = calculate(input());
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Monthly payment',
      value: '2,547.62',
      hint: undefined,
    });
  });

  it('shows PMI, when it ends and a PMI column', () => {
    const readout = calculate(input({ downPaymentPercent: 10 }));
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('2,950.44');
    expect(stats?.kind === 'stats' && stats.stats[0]?.hint).toBe('2,800.44 once PMI ends');
    expect(readout.sections).toContainEqual(expect.objectContaining({ kind: 'note' }));
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.columns).toContain('PMI');
  });

  it('formats terms', () => {
    expect(formatTerm(109)).toBe('9 years 1 month');
    expect(formatTerm(360)).toBe('30 years');
    expect(formatTerm(5)).toBe('5 months');
  });
});
