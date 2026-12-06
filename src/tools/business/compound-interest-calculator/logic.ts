import { projectGrowth, type GrowthResult } from '@/engines/compound-growth';
import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const COMPOUNDS: Record<Inputs['compounding'], number> = {
  annually: 1,
  semiannually: 2,
  quarterly: 4,
  monthly: 12,
  daily: 365,
};

const DEPOSITS: Record<Inputs['contributionFrequency'], number> = { monthly: 12, yearly: 1 };

export function compoundInterest(input: Inputs): GrowthResult {
  const { principal, contribution, annualRate, years } = input;
  if (!(principal >= 0) || !(contribution >= 0)) throw new ToolError(s.negativeAmount);
  if (!(annualRate >= 0)) throw new ToolError(s.negativeRate);
  if (annualRate > 100) throw new ToolError(s.rateTooHigh);
  if (!(years >= 0)) throw new ToolError(s.negativeTime);
  if (years > 100) throw new ToolError(s.tooLong);
  return projectGrowth(
    {
      principal,
      annualRate,
      compoundsPerYear: COMPOUNDS[input.compounding],
      contribution,
      contributionsPerYear: DEPOSITS[input.contributionFrequency],
      timing: input.timing,
    },
    years,
  );
}

const money = (value: number) => formatFixed(value, 2);

export function calculate(input: Inputs): Readout {
  const result = compoundInterest(input);
  if (result.balance === 0) {
    return { sections: [{ kind: 'note', tone: 'info', text: s.nothingYet }] };
  }
  const perYear = DEPOSITS[input.contributionFrequency];
  const deposits = result.deposited - input.principal;
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.finalBalance, value: money(result.balance) },
          {
            label: s.totalDeposited,
            value: money(result.deposited),
            hint:
              deposits > 0 ? s.depositedHint(money(input.principal), money(deposits)) : undefined,
          },
          { label: s.interestEarned, value: money(result.interest) },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          {
            label: s.effectiveRate,
            value: s.percent(result.effectiveAnnualRate * 100, 4),
            mono: true,
          },
          ...(perYear > 1
            ? [
                {
                  label: s.ratePerPeriod,
                  value: s.percent(result.ratePerPeriod * 100, 6),
                  mono: true,
                },
              ]
            : []),
          {
            label: s.interestShare,
            value: s.percent(result.balance > 0 ? (result.interest / result.balance) * 100 : 0, 1),
            mono: true,
          },
          ...(result.deposited > 0
            ? [
                {
                  label: s.growthMultiple,
                  value: s.multiple(result.balance / result.deposited),
                  mono: true,
                },
              ]
            : []),
        ],
      },
      ...(result.years.length > 0
        ? [
            {
              kind: 'table' as const,
              title: s.yearByYear,
              columns: [s.yearColumn, s.depositedColumn, s.interestColumn, s.balanceColumn],
              rows: result.years.map((row) => {
                const inYear = row.periods - (row.year - 1) * perYear;
                const label =
                  inYear < perYear && perYear === 12
                    ? s.partYear(row.year, inYear)
                    : String(row.year);
                return [label, money(row.deposited), money(row.interest), money(row.balance)];
              }),
              numeric: [0, 1, 2, 3],
            },
          ]
        : []),
    ],
  };
}
