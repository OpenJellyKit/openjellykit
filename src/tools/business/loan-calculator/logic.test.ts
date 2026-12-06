import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { calculateLoan, formatTerm, loanReadout, monthlyPayment, yearlySchedule } from './logic';

const base = { amount: 200_000, annualRate: 6, years: 30, extraMonthly: 0 };

/**
 * A second implementation to check against: the textbook month-by-month recurrence, carried in
 * 80-digit decimal arithmetic so that nothing is rounded. Gives the balance and the interest
 * charged so far after each month.
 */
function exactSchedule(amount: number, annualRate: number, months: number, extra: number) {
  const Exact = Decimal.clone({ precision: 80 });
  const rate = new Exact(annualRate).div(1200);
  const growth = rate.plus(1).pow(months);
  const payment = rate.isZero()
    ? new Exact(amount).div(months)
    : new Exact(amount).mul(rate).mul(growth).div(growth.minus(1));
  const rows: { balance: number; interestToDate: number }[] = [];
  let balance = new Exact(amount);
  let interestToDate = new Exact(0);
  for (let month = 1; month <= months; month += 1) {
    interestToDate = interestToDate.plus(balance.mul(rate));
    balance = balance.mul(rate.plus(1)).minus(payment).minus(extra);
    const cleared = month === months || (extra > 0 && balance.lt('0.005'));
    rows.push({
      balance: cleared ? 0 : balance.toNumber(),
      interestToDate: interestToDate.toNumber(),
    });
    if (cleared) break;
  }
  return rows;
}

describe('monthlyPayment', () => {
  it('matches published amortization figures', () => {
    // 200,000 at 6% over 30 years is the textbook 1,199.10.
    expect(monthlyPayment(200_000, 0.06 / 12, 360)).toBeCloseTo(1199.1, 2);
    // 25,000 at 7.5% over 5 years.
    expect(monthlyPayment(25_000, 0.075 / 12, 60)).toBeCloseTo(500.95, 2);
    // 10,000 at 12% over 1 year.
    expect(monthlyPayment(10_000, 0.01, 12)).toBeCloseTo(888.49, 2);
  });

  it('divides evenly at zero interest', () => {
    expect(monthlyPayment(12_000, 0, 24)).toBe(500);
  });

  it('approaches the zero-interest payment as the rate shrinks', () => {
    expect(monthlyPayment(12_000, 1e-12, 24)).toBeCloseTo(500, 6);
    expect(monthlyPayment(12_000, 1e-300, 24)).toBeCloseTo(500, 6);
  });

  it('tends to interest-only instead of overflowing at the highest rate and longest term', () => {
    // (1 + r)^1200 is far past the largest double here; the payment is one month of interest.
    expect(monthlyPayment(1000, 1000 / 1200, 1200)).toBeCloseTo(833.3333, 4);
    expect(monthlyPayment(1000, 968 / 1200, 1200)).toBeCloseTo(806.6667, 4);
  });
});

describe('calculateLoan', () => {
  it('computes totals for a standard mortgage', () => {
    const result = calculateLoan(base);
    expect(result.monthlyPayment).toBe(1199.1);
    expect(result.months).toBe(360);
    expect(result.totalInterest).toBeGreaterThan(231_670);
    expect(result.totalInterest).toBeLessThan(231_680);
    expect(result.totalPaid).toBeCloseTo(200_000 + result.totalInterest, 2);
  });

  it('always ends on a zero balance, with principal summing to the amount', () => {
    for (const input of [
      base,
      { amount: 9999.99, annualRate: 4.35, years: 3, extraMonthly: 0 },
      { amount: 1000, annualRate: 29.9, years: 1.5, extraMonthly: 0 },
      { amount: 350_000, annualRate: 3.125, years: 25, extraMonthly: 250 },
      { amount: 500, annualRate: 0, years: 1, extraMonthly: 0 },
    ]) {
      const { schedule } = calculateLoan(input);
      expect(schedule.at(-1)?.balance, JSON.stringify(input)).toBe(0);
      const principal = schedule.reduce((sum, row) => sum + row.principal, 0);
      expect(principal, JSON.stringify(input)).toBeCloseTo(input.amount, 2);
      for (const row of schedule) {
        expect(row.payment).toBeCloseTo(row.interest + row.principal, 2);
        expect(row.balance).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('matches published amortization tables to the cent', () => {
    // 100,000 at 6% over 30 years: 599.55 a month, 115,838.19 interest, and the well-known
    // balances of 93,054.36 after five years and 83,685.72 after ten.
    const result = calculateLoan({ amount: 100_000, annualRate: 6, years: 30, extraMonthly: 0 });
    expect(result.monthlyPayment).toBe(599.55);
    expect(result.totalInterest).toBe(115_838.19);
    expect(result.totalPaid).toBe(215_838.19);
    expect(result.schedule[59]?.balance).toBe(93_054.36);
    expect(result.schedule[119]?.balance).toBe(83_685.72);
    expect(result.schedule[0]).toEqual({
      month: 1,
      payment: 599.55,
      interest: 500,
      principal: 99.55,
      balance: 99_900.45,
    });

    expect(calculateLoan(base).totalInterest).toBe(231_676.38);
    expect(calculateLoan(base).totalPaid).toBe(431_676.38);
  });

  it('runs for exactly the term, with a last payment like every other', () => {
    // Each of these used to end on a balloon payment or finish months early, because the payment
    // was rounded to the cent before the schedule was run and the half cent compounded.
    for (const [amount, annualRate, years, payment, totalInterest] of [
      [5_000, 12, 40, 50.42, 19_204],
      [150_000, 12.75, 40, 1_603.79, 619_821.39],
      [1_000, 25, 30, 20.85, 6_504.48],
      [99.99, 9.99, 30, 0.88, 215.64],
    ] as const) {
      const label = `${amount} at ${annualRate}% over ${years} years`;
      const result = calculateLoan({ amount, annualRate, years, extraMonthly: 0 });
      expect(result.monthlyPayment, label).toBe(payment);
      expect(result.months, label).toBe(years * 12);
      expect(result.schedule, label).toHaveLength(years * 12);
      expect(result.totalInterest, label).toBe(totalInterest);
      expect(result.monthsSaved, label).toBe(0);
      const last = result.schedule.at(-1);
      expect(last?.balance, label).toBe(0);
      expect(Math.abs((last?.payment ?? 0) - payment), label).toBeLessThanOrEqual(0.02);
    }
  });

  it('keeps every payment within two cents of the level payment across rates and terms', () => {
    let checked = 0;
    for (let annualRate = 0; annualRate <= 36; annualRate += 0.75) {
      for (const years of [5, 10, 15, 20, 25, 30, 35, 40]) {
        for (const amount of [5_000, 150_000, 750_000]) {
          const label = `${amount} at ${annualRate}% over ${years} years`;
          const months = years * 12;
          const level = monthlyPayment(amount, annualRate / 1200, months);
          const result = calculateLoan({ amount, annualRate, years, extraMonthly: 0 });
          expect(result.months, label).toBe(months);
          const furthest = Math.max(...result.schedule.map((row) => Math.abs(row.payment - level)));
          expect(furthest, label).toBeLessThan(0.02 + 1e-9);
          // The cost of the loan is the level payment times the term, nothing more.
          expect(Math.abs(result.totalPaid - level * months), label).toBeLessThan(0.006);
          expect(result.schedule.at(-1)?.balance, label).toBe(0);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(49 * 8 * 3);
  });

  it('agrees month by month with exact decimal arithmetic', () => {
    for (const [amount, annualRate, months, extra] of [
      [200_000, 6, 360, 0],
      [5_000, 12, 480, 0],
      [150_000, 12.75, 480, 0],
      [1_000, 25, 360, 0],
      [99.99, 9.99, 360, 0],
      [750_000, 36, 480, 0],
      [1_000, 60, 600, 0],
      [12_000, 0, 24, 0],
      [200_000, 6, 360, 200],
      [350_000, 3.125, 300, 250],
      [25_000, 7.5, 60, 1_000],
      [1_000, 60, 600, 0.01],
      [9_000, 0, 36, 125],
    ] as const) {
      const label = `${amount} at ${annualRate}% over ${months} months with ${extra} extra`;
      const exact = exactSchedule(amount, annualRate, months, extra);
      const { schedule } = calculateLoan({
        amount,
        annualRate,
        years: months / 12,
        extraMonthly: extra,
      });
      expect(schedule, label).toHaveLength(exact.length);
      let interestToDate = 0;
      let furthest = 0;
      schedule.forEach((row, index) => {
        interestToDate += row.interest;
        const reference = exact[index];
        if (!reference) return;
        furthest = Math.max(
          furthest,
          Math.abs(row.balance - reference.balance),
          Math.abs(interestToDate - reference.interestToDate),
        );
      });
      // Half a cent is the most that rounding to the cent can move a figure.
      expect(furthest, label).toBeLessThan(0.005 + 1e-6);
    }
  });

  it('makes every row and every total add up', () => {
    for (const input of [
      base,
      { amount: 5_000, annualRate: 12, years: 40, extraMonthly: 0 },
      { amount: 1_000, annualRate: 25, years: 30, extraMonthly: 0 },
      { amount: 350_000, annualRate: 3.125, years: 25, extraMonthly: 250 },
      { amount: 200_000, annualRate: 6, years: 30, extraMonthly: 200 },
      { amount: 1_000, annualRate: 1000, years: 100, extraMonthly: 0 },
      { amount: 1_000, annualRate: 1000, years: 100, extraMonthly: 50 },
      { amount: 1, annualRate: 0, years: 100, extraMonthly: 0 },
    ]) {
      const label = JSON.stringify(input);
      const result = calculateLoan(input);
      const total = (key: 'payment' | 'interest' | 'principal') =>
        Math.round(result.schedule.reduce((sum, row) => sum + row[key] * 100, 0)) / 100;
      expect(total('interest'), label).toBe(result.totalInterest);
      expect(total('payment'), label).toBe(result.totalPaid);
      expect(total('principal'), label).toBe(input.amount);
      expect(result.totalPaid, label).toBeCloseTo(input.amount + result.totalInterest, 2);

      let previous = input.amount;
      for (const row of result.schedule) {
        expect(row.payment, label).toBeCloseTo(row.interest + row.principal, 6);
        expect(row.interest, label).toBeGreaterThanOrEqual(0);
        expect(row.principal, label).toBeGreaterThanOrEqual(0);
        expect(row.balance, label).toBeLessThanOrEqual(previous);
        previous = row.balance;
      }
      expect(previous, label).toBe(0);
    }
  });

  it('gives sensible figures at the limits of what it accepts', () => {
    // 1,000% a year for 100 years: (1 + r)^1200 overflows, which used to make the payment NaN.
    const result = calculateLoan({ amount: 1000, annualRate: 1000, years: 100, extraMonthly: 0 });
    expect(result).toMatchObject({
      monthlyPayment: 833.33,
      months: 1200,
      totalInterest: 999_000,
      totalPaid: 1_000_000,
      interestSaved: 0,
      monthsSaved: 0,
    });
    // Almost nothing but interest is paid until the final months.
    expect(result.schedule[0]).toEqual({
      month: 1,
      payment: 833.33,
      interest: 833.33,
      principal: 0,
      balance: 1000,
    });
    expect(result.schedule.at(-1)).toMatchObject({ month: 1200, balance: 0 });
    expect(result.schedule.at(-1)?.payment).toBeCloseTo(833.33, 1);

    for (const annualRate of [100, 500, 968, 969, 1000]) {
      for (const years of [50, 99.5, 100]) {
        for (const extraMonthly of [0, 0.01, 50]) {
          const input = { amount: 1000, annualRate, years, extraMonthly };
          const label = JSON.stringify(input);
          const limit = calculateLoan(input);
          const figures = [
            limit.monthlyPayment,
            limit.totalInterest,
            limit.totalPaid,
            limit.interestSaved,
            ...limit.schedule.flatMap((row) => [
              row.payment,
              row.interest,
              row.principal,
              row.balance,
            ]),
          ];
          expect(figures.every(Number.isFinite), label).toBe(true);
          expect(limit.monthlyPayment, label).toBeCloseTo((1000 * annualRate) / 1200, 2);
          expect(limit.schedule.at(-1)?.balance, label).toBe(0);
          if (extraMonthly === 0) expect(limit.months, label).toBe(Math.round(years * 12));
          else expect(limit.months, label).toBeLessThanOrEqual(Math.round(years * 12));
        }
      }
    }
  });

  it('ends early on a smaller final payment when extra is paid', () => {
    const result = calculateLoan({ ...base, extraMonthly: 200 });
    expect(result.months).toBe(252);
    expect(result.totalInterest).toBe(151_875.87);
    const regular = result.schedule.slice(0, -1);
    for (const row of regular) expect(Math.abs(row.payment - 1399.1)).toBeLessThanOrEqual(0.02);
    const last = result.schedule.at(-1);
    expect(last?.payment).toBe(701.51);
    expect(last?.balance).toBe(0);
  });

  it('charges no interest at 0%', () => {
    const result = calculateLoan({ amount: 12_000, annualRate: 0, years: 2, extraMonthly: 0 });
    expect(result).toMatchObject({
      monthlyPayment: 500,
      totalInterest: 0,
      totalPaid: 12_000,
      months: 24,
    });
  });

  it('shortens the term and saves interest with extra payments', () => {
    const result = calculateLoan({ ...base, extraMonthly: 200 });
    expect(result.months).toBeLessThan(360);
    expect(result.monthsSaved).toBe(360 - result.months);
    expect(result.monthsSaved).toBeGreaterThan(90);
    expect(result.interestSaved).toBeGreaterThan(60_000);
    expect(result.totalInterest).toBeCloseTo(
      calculateLoan(base).totalInterest - result.interestSaved,
      2,
    );
  });

  it('pays off in one month when the extra covers everything', () => {
    const result = calculateLoan({ amount: 1000, annualRate: 12, years: 5, extraMonthly: 5000 });
    expect(result.months).toBe(1);
    expect(result.totalPaid).toBe(1010);
  });

  it('accepts fractional years', () => {
    expect(calculateLoan({ amount: 6000, annualRate: 0, years: 0.5, extraMonthly: 0 }).months).toBe(
      6,
    );
  });

  it('rejects impossible inputs with clear messages', () => {
    expect(() => calculateLoan({ ...base, amount: 0 })).toThrow(/amount greater than zero/);
    expect(() => calculateLoan({ ...base, annualRate: -1 })).toThrow(/cannot be negative/);
    expect(() => calculateLoan({ ...base, years: 0 })).toThrow(ToolError);
    expect(() => calculateLoan({ ...base, years: 101 })).toThrow(/100 years/);
    expect(() => calculateLoan({ ...base, extraMonthly: -5 })).toThrow(ToolError);
    expect(() => calculateLoan({ ...base, amount: Number.NaN })).toThrow(ToolError);
  });

  it('says so when the amounts are too large to work with, instead of returning NaN', () => {
    for (const input of [
      { ...base, amount: Number.MAX_VALUE },
      { ...base, amount: Number.POSITIVE_INFINITY },
      { ...base, extraMonthly: Number.POSITIVE_INFINITY },
      { amount: 1e306, annualRate: 1000, years: 100, extraMonthly: 0 },
    ]) {
      expect(() => calculateLoan(input), JSON.stringify(input)).toThrow(
        new ToolError('Those amounts are too large to calculate.'),
      );
    }
  });
});

describe('yearlySchedule', () => {
  it('groups months into years and carries the closing balance', () => {
    const { schedule } = calculateLoan({
      amount: 24_000,
      annualRate: 5,
      years: 2.5,
      extraMonthly: 0,
    });
    const years = yearlySchedule(schedule);
    expect(years.map((year) => year.year)).toEqual([1, 2, 3]);
    expect(years.at(-1)?.balance).toBe(0);
    expect(years.reduce((sum, year) => sum + year.principal, 0)).toBeCloseTo(24_000, 2);
    expect(years[0]?.balance).toBe(schedule[11]?.balance);
  });
});

describe('presentation', () => {
  it('formats terms', () => {
    expect(formatTerm(360)).toBe('30 years');
    expect(formatTerm(13)).toBe('1 year 1 month');
    expect(formatTerm(7)).toBe('7 months');
  });

  it('shows figures, not dashes, at the highest rate and longest term', () => {
    const { sections } = loanReadout({
      amount: 1000,
      annualRate: 1000,
      years: 100,
      extraMonthly: 0,
    });
    const [stats, cost, table] = sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '833.33',
      '999,000.00',
      '1,000,000.00',
      '100 years',
    ]);
    expect(cost?.kind === 'rows' && cost.rows.map((row) => row.value)).toEqual(['99,900%', '1200']);
    expect(table?.kind === 'table' && table.rows).toHaveLength(100);
    expect(JSON.stringify(sections)).not.toContain('–');
  });

  it('reports the term that was entered when nothing extra is paid', () => {
    for (const [amount, annualRate, years] of [
      [5_000, 12, 40],
      [1_000, 25, 30],
      [99.99, 9.99, 30],
    ] as const) {
      const { sections } = loanReadout({ amount, annualRate, years, extraMonthly: 0 });
      const [stats, cost] = sections;
      expect(stats?.kind === 'stats' && stats.stats.at(-1)).toEqual({
        label: 'Paid off in',
        value: `${years} years`,
      });
      expect(cost?.kind === 'rows' && cost.rows.at(-1)?.value).toBe(String(years * 12));
    }
  });

  it('leads with the monthly payment and explains savings', () => {
    const [stats] = loanReadout(base).sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toMatchObject({
      label: 'Monthly payment',
      value: '1,199.10',
    });
    const withExtra = loanReadout({ ...base, extraMonthly: 200 });
    expect(
      withExtra.sections.some(
        (section) => section.kind === 'note' && /sooner and saves/.test(section.text),
      ),
    ).toBe(true);
  });
});
