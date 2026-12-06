import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Cagr = {
  years: number;
  /** As a fraction: 0.1 is 10% a year. */
  rate: number;
  /** Total change as a fraction. */
  change: number;
  multiple: number;
};

export function cagr(input: Inputs): Cagr {
  const { startValue, endValue, period } = input;
  if (!(startValue > 0)) throw new ToolError(s.enterAStart);
  if (!(endValue >= 0)) throw new ToolError(s.negativeEnd);
  if (!(period > 0)) throw new ToolError(s.enterAPeriod);
  const years = input.periodUnit === 'months' ? period / 12 : period;
  if (years > 100) throw new ToolError(s.periodTooLong);
  const multiple = endValue / startValue;
  // exp(ln(m) / t) − 1 via expm1 keeps precision for tiny rates; ln(0) is −∞, which gives −100%.
  const rate = multiple === 0 ? -1 : Math.expm1(Math.log(multiple) / years);
  if (!Number.isFinite(rate) || !Number.isFinite(multiple)) throw new ToolError(s.tooLarge);
  return { years, rate, change: multiple - 1, multiple };
}

export function calculate(input: Inputs): Readout {
  const result = cagr(input);
  const notes: ReadoutSection[] = [];
  if (result.multiple === 0) notes.push({ kind: 'note', tone: 'warn', text: s.wiped });
  else if (result.years < 1) notes.push({ kind: 'note', tone: 'info', text: s.shortPeriod });

  const wholeYears = Math.floor(result.years);
  const path: ReadoutSection[] =
    wholeYears >= 1 && result.multiple > 0
      ? [
          {
            kind: 'table',
            title: s.pathTitle,
            columns: [s.yearColumn, s.valueColumn],
            rows: Array.from({ length: wholeYears + 1 }, (_, year) => [
              String(year),
              formatFixed(input.startValue * Math.pow(1 + result.rate, year), 2),
            ]),
            numeric: [0, 1],
          },
        ]
      : [];

  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.cagr,
            value: s.percent(result.rate * 100, 4),
            hint: s.cagrHint(s.yearsValue(result.years)),
          },
          { label: s.totalChange, value: s.signedPercent(result.change * 100, 2) },
          { label: s.multiple, value: s.multipleValue(result.multiple) },
        ],
      },
      ...notes,
      {
        kind: 'code',
        title: s.formulaTitle,
        text: s.formula(
          formatFixed(input.endValue, 2),
          formatFixed(input.startValue, 2),
          s.yearsValue(result.years),
          s.percent(result.rate * 100, 4),
        ),
        wrap: true,
      },
      ...path,
    ],
  };
}
