import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** PMI is needed above this loan-to-value at the start… */
const PMI_NEEDED_ABOVE = 0.8;
/** …and stops once the scheduled balance falls to this share of the original price. */
const PMI_ENDS_AT = 0.78;

export type MortgageYear = {
  year: number;
  principal: number;
  interest: number;
  pmi: number;
  balance: number;
};

export type Mortgage = {
  downPayment: number;
  loan: number;
  months: number;
  /** Principal and interest, the same every month. */
  payment: number;
  tax: number;
  insurance: number;
  pmi: number;
  hoa: number;
  /** How many monthly payments include PMI. */
  pmiMonths: number;
  totalInterest: number;
  totalPmi: number;
  /** Every payment over the term: principal, interest, PMI, tax, insurance and fees. */
  totalPaid: number;
  years: MortgageYear[];
};

/** The fixed monthly payment that clears `loan` in `months` at `rate` a month. */
export function annuityPayment(loan: number, rate: number, months: number): number {
  if (rate === 0) return loan / months;
  // loan·r / (1 − (1 + r)^−n), written so that a long term at a high rate cannot overflow.
  return (loan * rate) / -Math.expm1(-months * Math.log1p(rate));
}

/** The balance after `paid` scheduled payments, in closed form so no rounding error builds up. */
export function balanceAfter(loan: number, rate: number, months: number, paid: number): number {
  if (paid >= months) return 0;
  if (rate === 0) return loan - (loan / months) * paid;
  const log = Math.log1p(rate);
  // loan·((1 + r)^n − (1 + r)^k) / ((1 + r)^n − 1), divided through by (1 + r)^n so that
  // neither power can overflow.
  return (loan * Math.expm1((paid - months) * log)) / Math.expm1(-months * log);
}

export function downPaymentOf(input: Inputs): number {
  return input.downPaymentUnit === 'percent'
    ? (input.homePrice * input.downPaymentPercent) / 100
    : input.downPaymentAmount;
}

export function calculateMortgage(input: Inputs): Mortgage {
  const { homePrice, annualRate, years, propertyTax, insurance, pmiRate, hoa } = input;
  if (!(homePrice > 0)) throw new ToolError(s.enterAPrice);
  const downPayment = downPaymentOf(input);
  if (!(downPayment >= 0)) throw new ToolError(s.negativeDown);
  if (downPayment >= homePrice) throw new ToolError(s.downTooLarge);
  if (!(annualRate >= 0)) throw new ToolError(s.negativeRate);
  if (annualRate > 100) throw new ToolError(s.rateTooHigh);
  if (!(years >= 1)) throw new ToolError(s.enterATerm);
  if (years > 50) throw new ToolError(s.termTooLong);
  if (![propertyTax, insurance, pmiRate, hoa].every((value) => value >= 0)) {
    throw new ToolError(s.negativeCost);
  }
  if (pmiRate > 10) throw new ToolError(s.pmiTooHigh);

  const loan = homePrice - downPayment;
  const months = Math.round(years * 12);
  const rate = annualRate / 100 / 12;
  const payment = annuityPayment(loan, rate, months);
  const balance = (paid: number) => balanceAfter(loan, rate, months, paid);

  const needsPmi = pmiRate > 0 && loan > PMI_NEEDED_ABOVE * homePrice;
  const pmi = needsPmi ? (loan * pmiRate) / 100 / 12 : 0;
  let pmiMonths = 0;
  if (needsPmi) {
    const floor = PMI_ENDS_AT * homePrice;
    while (pmiMonths < months && balance(pmiMonths) > floor) pmiMonths += 1;
  }

  const rows: MortgageYear[] = [];
  for (let year = 1; (year - 1) * 12 < months; year += 1) {
    const first = (year - 1) * 12;
    const last = Math.min(year * 12, months);
    const principal = balance(first) - balance(last);
    const withPmi = Math.max(0, Math.min(last, pmiMonths) - first);
    rows.push({
      year,
      principal,
      interest: payment * (last - first) - principal,
      pmi: pmi * withPmi,
      balance: balance(last),
    });
  }

  const tax = propertyTax / 12;
  const insure = insurance / 12;
  const totalInterest = payment * months - loan;
  const totalPmi = pmi * pmiMonths;
  const totalPaid = payment * months + totalPmi + (tax + insure + hoa) * months;
  if (![payment, totalInterest, totalPaid].every(Number.isFinite)) {
    throw new ToolError(s.tooLarge);
  }
  return {
    downPayment,
    loan,
    months,
    payment,
    tax,
    insurance: insure,
    pmi,
    hoa,
    pmiMonths,
    totalInterest,
    totalPmi,
    totalPaid,
    years: rows,
  };
}

export function formatTerm(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return s.monthCount(rest);
  if (rest === 0) return s.yearCount(years);
  return s.term(s.yearCount(years), s.monthCount(rest));
}

const money = (value: number) => formatFixed(value, 2);

export function calculate(input: Inputs): Readout {
  const m = calculateMortgage(input);
  const withoutPmi = m.payment + m.tax + m.insurance + m.hoa;
  const first = withoutPmi + (m.pmiMonths > 0 ? m.pmi : 0);
  const hasPmi = m.pmiMonths > 0;
  const pmiNote: ReadoutSection[] =
    hasPmi && m.pmiMonths < m.months
      ? [{ kind: 'note', tone: 'info', text: s.pmiNote(formatTerm(m.pmiMonths)) }]
      : [];
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.monthlyPayment,
            value: money(first),
            hint: hasPmi ? s.afterPmi(money(withoutPmi)) : undefined,
          },
          { label: s.loanAmount, value: money(m.loan) },
          { label: s.totalInterest, value: money(m.totalInterest) },
          {
            label: s.totalPaid,
            value: money(m.totalPaid),
            hint: s.totalPaidHint(formatTerm(m.months)),
          },
        ],
      },
      {
        kind: 'rows',
        title: s.breakdown,
        rows: [
          { label: s.principalAndInterest, value: money(m.payment), mono: true },
          { label: s.propertyTax, value: money(m.tax), mono: true },
          { label: s.insurance, value: money(m.insurance), mono: true },
          ...(hasPmi ? [{ label: s.pmi, value: money(m.pmi), mono: true }] : []),
          ...(m.hoa > 0 ? [{ label: s.hoa, value: money(m.hoa), mono: true }] : []),
        ],
      },
      ...pmiNote,
      {
        kind: 'rows',
        title: s.loanDetails,
        rows: [
          {
            label: s.downPayment,
            value: s.downPaymentValue(
              money(m.downPayment),
              s.number((m.downPayment / input.homePrice) * 100, 2),
            ),
            mono: true,
          },
          {
            label: s.loanToValue,
            value: s.ltvValue(s.number((m.loan / input.homePrice) * 100, 2)),
            mono: true,
          },
          {
            label: s.pmiEnds,
            value: hasPmi ? formatTerm(m.pmiMonths) : s.noPmi,
            mono: true,
          },
          ...(hasPmi ? [{ label: s.pmiTotal, value: money(m.totalPmi), mono: true }] : []),
        ],
      },
      {
        kind: 'table',
        title: s.yearByYear,
        columns: hasPmi
          ? [s.yearColumn, s.principalColumn, s.interestColumn, s.pmiColumn, s.balanceColumn]
          : [s.yearColumn, s.principalColumn, s.interestColumn, s.balanceColumn],
        rows: m.years.map((row) => [
          String(row.year),
          money(row.principal),
          money(row.interest),
          ...(hasPmi ? [money(row.pmi)] : []),
          money(row.balance),
        ]),
        numeric: hasPmi ? [0, 1, 2, 3, 4] : [0, 1, 2, 3],
      },
    ],
  };
}
