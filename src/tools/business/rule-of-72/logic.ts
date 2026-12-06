import { doublingYears } from '@/engines/compound-growth';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const COMPOUNDS: Record<Inputs['compounding'], number | 'continuous'> = {
  annually: 1,
  monthly: 12,
  daily: 365,
  continuous: 'continuous',
};

export type Doubling = {
  /** 72 ÷ rate. */
  estimate: number;
  /** ln 2 over the log growth per year at the chosen compounding. */
  exact: number;
  rule70: number;
  rule69: number;
};

export function doubling(input: Inputs): Doubling {
  const rate = input.annualRate;
  if (!(rate > 0)) throw new ToolError(s.enterARate);
  if (rate > 1000) throw new ToolError(s.rateTooHigh);
  // Below this the working rounds the rate to 0, and far below it 72 ÷ rate overflows.
  if (rate < 0.0001) throw new ToolError(s.rateTooLow);
  return {
    estimate: 72 / rate,
    exact: doublingYears(rate, COMPOUNDS[input.compounding]),
    rule70: 70 / rate,
    rule69: 69.3 / rate,
  };
}

const WORKING = {
  annually: s.working,
  monthly: s.workingMonthly,
  daily: s.workingDaily,
  continuous: s.workingContinuous,
} as const;

export function calculate(input: Inputs): Readout {
  const result = doubling(input);
  const rate = s.number(input.annualRate, 4);
  const error = result.estimate - result.exact;
  const wholeMonths = Math.round(result.exact * 12);
  const notes: ReadoutSection[] =
    input.annualRate < 2 || input.annualRate > 20
      ? [{ kind: 'note', tone: 'warn', text: s.highRate }]
      : [];
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.estimate,
            value: s.yearsValue(result.estimate),
            hint: s.estimateHint(rate),
          },
          {
            label: s.exact,
            value: s.yearsValue(result.exact),
            hint: s.yearsAndMonths(Math.floor(wholeMonths / 12), wholeMonths % 12),
          },
          {
            label: s.error,
            value: s.errorValue(s.number(error, 3), s.number((error / result.exact) * 100, 2)),
          },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.otherRules,
        rows: [
          { label: s.rule('70'), value: s.yearsValue(result.rule70), mono: true },
          { label: s.rule('69.3'), value: s.yearsValue(result.rule69), mono: true },
        ],
      },
      {
        kind: 'code',
        title: s.workingTitle,
        text: WORKING[input.compounding](
          rate,
          s.number(result.estimate, 4),
          s.number(result.exact, 4),
        ),
        wrap: true,
      },
    ],
  };
}
