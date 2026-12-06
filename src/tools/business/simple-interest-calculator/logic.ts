import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type SimpleInterest = {
  /** The term expressed in years. */
  years: number;
  interest: number;
  total: number;
  perYear: number;
  /** What the same rate compounded once a year would have earned over the same time. */
  compoundedYearly: number;
};

/** The term in years: months are twelfths, days are counted against the chosen day basis. */
export function termInYears(term: number, unit: Inputs['termUnit'], basis: number): number {
  if (unit === 'years') return term;
  if (unit === 'months') return term / 12;
  return term / basis;
}

export function simpleInterest(input: Inputs): SimpleInterest {
  const { principal, annualRate, term } = input;
  if (!(principal >= 0)) throw new ToolError(s.negativePrincipal);
  if (!(annualRate >= 0)) throw new ToolError(s.negativeRate);
  if (annualRate > 1000) throw new ToolError(s.rateTooHigh);
  if (!(term >= 0)) throw new ToolError(s.negativeTerm);
  const basis = input.dayBasis === '360' ? 360 : 365;
  const years = termInYears(term, input.termUnit, basis);
  if (years > 100) throw new ToolError(s.termTooLong);
  const rate = annualRate / 100;
  const interest = principal * rate * years;
  const compoundedYearly = principal * Math.expm1(years * Math.log1p(rate));
  if (!Number.isFinite(principal + interest)) throw new ToolError(s.tooLarge);
  return {
    years,
    interest,
    total: principal + interest,
    perYear: principal * rate,
    compoundedYearly,
  };
}

const money = (value: number) => formatFixed(value, 2);

export function calculate(input: Inputs): Readout {
  const result = simpleInterest(input);
  const basis = input.dayBasis === '360' ? 360 : 365;
  // Compounding can overflow where simple interest does not; then the comparison is left out.
  const showsCompound =
    Number.isFinite(result.compoundedYearly) && result.compoundedYearly - result.interest >= 0.005;
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.interest, value: money(result.interest) },
          {
            label: s.finalAmount,
            value: money(result.total),
            hint: s.finalHint(money(input.principal), money(result.interest)),
          },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.timeInYears, value: s.yearsValue(result.years), mono: true },
          { label: s.perYear, value: money(result.perYear), mono: true },
          { label: s.perMonth, value: money(result.perYear / 12), mono: true },
          ...(input.termUnit === 'days'
            ? [
                {
                  label: s.perDay(basis),
                  value: formatFixed(result.perYear / basis, 4),
                  mono: true,
                },
              ]
            : []),
          ...(showsCompound
            ? [
                {
                  label: s.compoundedYearly,
                  value: money(result.compoundedYearly),
                  mono: true,
                  hint: s.compoundedHint(money(result.compoundedYearly - result.interest)),
                },
              ]
            : []),
        ],
      },
      {
        kind: 'code',
        title: s.workingTitle,
        text: s.working(
          money(input.principal),
          s.rateValue(input.annualRate),
          s.yearsValue(result.years),
          money(result.interest),
        ),
        wrap: true,
      },
    ],
  };
}
