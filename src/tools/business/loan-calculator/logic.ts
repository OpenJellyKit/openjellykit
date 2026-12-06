import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

export type LoanInput = {
  /** Amount borrowed. */
  amount: number;
  /** Nominal annual interest rate, in percent. */
  annualRate: number;
  /** Term in years. Fractions are allowed (2.5 years = 30 months). */
  years: number;
  /** Extra paid toward the balance every month. */
  extraMonthly: number;
};

export type LoanMonth = {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
};

export type LoanYear = { year: number; interest: number; principal: number; balance: number };

export type LoanResult = {
  /** Scheduled payment before any extra. */
  monthlyPayment: number;
  months: number;
  totalInterest: number;
  totalPaid: number;
  schedule: LoanMonth[];
  /** Compared with paying no extra. Zero when there is no extra payment. */
  interestSaved: number;
  monthsSaved: number;
};

const cents = (value: number) => Math.round(value * 100) / 100;

/** The fixed monthly payment that clears `amount` in `months` at `monthlyRate`. */
export function monthlyPayment(amount: number, monthlyRate: number, months: number): number {
  if (monthlyRate === 0) return amount / months;
  // amount * r / (1 - (1 + r)^-months). The textbook form with (1 + r)^months overflows to
  // Infinity / Infinity at high rates over long terms; this one tends to interest-only instead.
  return (amount * monthlyRate) / -Math.expm1(-months * Math.log1p(monthlyRate));
}

/**
 * The balance left after `paid` months of the scheduled payment plus `extra`, before any rounding.
 * Negative once the loan would be overpaid.
 *
 * This is the closed form, not last month's balance minus this month's principal. A running
 * balance multiplies its own rounding error by (1 + rate) every month, which over a long term at a
 * high rate turns half a cent into a final payment that is wildly wrong.
 */
function balanceAfter(
  amount: number,
  monthlyRate: number,
  months: number,
  extra: number,
  paid: number,
): number {
  if (monthlyRate === 0) return amount - paid * (amount / months + extra);
  const log = Math.log1p(monthlyRate);
  // The share of the amount the scheduled payments have repaid:
  // ((1 + r)^paid - 1) / ((1 + r)^months - 1), arranged so that neither power can overflow.
  const repaid =
    Math.exp((paid - months) * log) * (Math.expm1(-paid * log) / Math.expm1(-months * log));
  // What the extra payments have taken off as well: each one, plus the interest it has saved since.
  const ahead = extra > 0 ? extra * (Math.expm1(paid * log) / monthlyRate) : 0;
  return amount * (1 - repaid) - ahead;
}

/**
 * The month-by-month schedule. Balances and interest are worked out at full precision and rounded
 * to the cent only for display: each row shows the change in the rounded running totals, so the
 * rows always add up to the totals and the last one lands on a balance of exactly zero.
 */
function amortize(amount: number, monthlyRate: number, months: number, extra: number): LoanMonth[] {
  const schedule: LoanMonth[] = [];
  let owed = amount;
  let interestToDate = 0;
  let shownBalance = cents(amount);
  let shownInterest = 0;
  for (let month = 1; month <= months; month += 1) {
    const left = balanceAfter(amount, monthlyRate, months, extra, month);
    // Without an extra payment the loan runs for exactly its term. With one, it ends in the first
    // month that would leave less than half a cent, and that month pays only what is still owed.
    const last = month === months || (extra > 0 && left < 0.005);
    interestToDate += owed * monthlyRate;
    owed = last ? 0 : left;

    const balance = cents(owed);
    const interestShown = cents(interestToDate);
    const interest = cents(interestShown - shownInterest);
    const principal = cents(shownBalance - balance);
    schedule.push({ month, payment: cents(interest + principal), interest, principal, balance });
    shownBalance = balance;
    shownInterest = interestShown;
    if (last) break;
  }
  return schedule;
}

export function calculateLoan(input: LoanInput): LoanResult {
  const { amount, annualRate, years, extraMonthly } = input;
  if (!(amount > 0)) throw new ToolError(s.enterALoanAmount);
  if (!(annualRate >= 0)) throw new ToolError(s.theInterestRateCannotBe);
  if (annualRate > 1000) throw new ToolError(s.thatInterestRateIs);
  if (!(years > 0)) throw new ToolError(s.enterATermLongerThan);
  if (!(extraMonthly >= 0)) throw new ToolError(s.theExtraPaymentCannotBe);

  const months = Math.max(1, Math.round(years * 12));
  if (months > 1200) throw new ToolError(s.theTermCannotBe);

  const monthlyRate = annualRate / 100 / 12;
  const payment = monthlyPayment(amount, monthlyRate, months);
  const base = amortize(amount, monthlyRate, months, 0);
  const schedule = extraMonthly > 0 ? amortize(amount, monthlyRate, months, extraMonthly) : base;

  const sum = (rows: LoanMonth[], key: 'interest' | 'payment') =>
    cents(rows.reduce((total, row) => total + row[key], 0));
  const totalInterest = sum(schedule, 'interest');
  const totalPaid = sum(schedule, 'payment');
  const baseInterest = sum(base, 'interest');
  // Amounts near the top of the number range overflow once multiplied out. Say so, rather than
  // hand back a result with Infinity or NaN in it.
  if (![payment, extraMonthly, totalPaid, baseInterest].every(Number.isFinite)) {
    throw new ToolError(s.tooLargeToCalculate);
  }
  return {
    monthlyPayment: cents(payment),
    months: schedule.length,
    totalInterest,
    totalPaid,
    schedule,
    interestSaved: cents(baseInterest - totalInterest),
    monthsSaved: base.length - schedule.length,
  };
}

/** Rolls the monthly schedule up into years. */
export function yearlySchedule(schedule: readonly LoanMonth[]): LoanYear[] {
  const years: LoanYear[] = [];
  for (const row of schedule) {
    const index = Math.floor((row.month - 1) / 12);
    const year = (years[index] ??= { year: index + 1, interest: 0, principal: 0, balance: 0 });
    year.interest = cents(year.interest + row.interest);
    year.principal = cents(year.principal + row.principal);
    year.balance = row.balance;
  }
  return years;
}

export function formatTerm(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [years > 0 ? s.yearCount(years) : '', rest > 0 ? s.monthCount(rest) : ''].filter(
    Boolean,
  );
  return parts.join(' ') || s.monthCount(0);
}

export function loanReadout(input: LoanInput): Readout {
  const result = calculateLoan(input);
  const money = (value: number) => formatFixed(value, 2);
  const withExtra = input.extraMonthly > 0;
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: withExtra ? s.monthlyPaymentWithExtra : s.monthlyPayment,
            value: money(result.monthlyPayment + input.extraMonthly),
            hint: withExtra
              ? s.scheduledExtra(money(result.monthlyPayment), money(input.extraMonthly))
              : undefined,
          },
          { label: s.totalInterest, value: money(result.totalInterest) },
          { label: s.totalRepaid, value: money(result.totalPaid) },
          { label: s.paidOffIn, value: formatTerm(result.months) },
        ],
      },
      ...(withExtra && result.monthsSaved > 0
        ? [
            {
              kind: 'note' as const,
              tone: 'ok' as const,
              text: s.payingExtraEachMonth(
                money(input.extraMonthly),
                formatTerm(result.monthsSaved),
                money(result.interestSaved),
              ),
            },
          ]
        : []),
      {
        kind: 'rows',
        title: s.costOfBorrowing,
        rows: [
          {
            label: s.interestAsAShare,
            value: `${formatNumber((result.totalInterest / input.amount) * 100, 1)}%`,
            mono: true,
          },
          { label: s.numberOfPayments, value: String(result.months), mono: true },
        ],
      },
      {
        kind: 'table',
        title: s.yearByYear,
        columns: [s.year, s.principalPaid, s.interestPaid, s.balanceAtYearEnd],
        rows: yearlySchedule(result.schedule).map((year) => [
          String(year.year),
          money(year.principal),
          money(year.interest),
          money(year.balance),
        ]),
        numeric: [0, 1, 2, 3],
      },
    ],
  };
}
