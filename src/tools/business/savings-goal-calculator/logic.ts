import {
  contributionToReach,
  periodsToReach,
  projectGrowth,
  type GrowthPlan,
  type GrowthResult,
} from '@/engines/compound-growth';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const MAX_MONTHS = 1200;

export type SavingsPlan =
  | { kind: 'reached' }
  | { kind: 'deposit'; monthlyDeposit: number; months: number; growth: GrowthResult }
  | { kind: 'time'; months: number; growth: GrowthResult };

function validate(input: Inputs): void {
  if (!(input.goal > 0)) throw new ToolError(s.enterAGoal);
  if (!(input.current >= 0)) throw new ToolError(s.negativeSaved);
  if (!(input.annualRate >= 0)) throw new ToolError(s.negativeRate);
  if (input.annualRate > 100) throw new ToolError(s.rateTooHigh);
}

/** Savings compound monthly and each deposit lands at the end of its month. */
const base = (input: Inputs): Omit<GrowthPlan, 'contribution'> => ({
  principal: input.current,
  annualRate: input.annualRate,
  compoundsPerYear: 12,
  contributionsPerYear: 12,
  timing: 'end',
});

const monthly = (input: Inputs, contribution: number): GrowthPlan => ({
  ...base(input),
  contribution,
});

export function planSavings(input: Inputs): SavingsPlan {
  validate(input);
  if (input.current >= input.goal) return { kind: 'reached' };

  if (input.solveFor === 'deposit') {
    if (!(input.years > 0)) throw new ToolError(s.enterATime);
    if (input.years > 100) throw new ToolError(s.timeTooLong);
    const months = Math.max(1, Math.round(input.years * 12));
    const monthlyDeposit = contributionToReach(base(input), input.goal, months);
    return {
      kind: 'deposit',
      monthlyDeposit,
      months,
      growth: projectGrowth(monthly(input, monthlyDeposit), months / 12),
    };
  }

  if (!(input.monthlyDeposit >= 0)) throw new ToolError(s.negativeDeposit);
  const plan = monthly(input, input.monthlyDeposit);
  const months = periodsToReach(plan, input.goal);
  if (months === Infinity) throw new ToolError(s.neverReached);
  if (months > MAX_MONTHS) throw new ToolError(s.tooFar);
  return { kind: 'time', months, growth: projectGrowth(plan, months / 12) };
}

export function formatMonths(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return s.months(rest);
  if (rest === 0) return s.yearCount(years);
  return s.yearsAndMonths(s.yearCount(years), s.months(rest));
}

const money = (value: number) => formatFixed(value, 2);

function yearTable(growth: GrowthResult): ReadoutSection {
  return {
    kind: 'table',
    title: s.yearByYear,
    columns: [s.yearColumn, s.depositedColumn, s.interestColumn, s.balanceColumn],
    rows: growth.years.map((row) => {
      const inYear = row.periods - (row.year - 1) * 12;
      return [
        inYear < 12 ? s.partYear(row.year, inYear) : String(row.year),
        money(row.deposited),
        money(row.interest),
        money(row.balance),
      ];
    }),
    numeric: [0, 1, 2, 3],
  };
}

export function calculate(input: Inputs): Readout {
  const plan = planSavings(input);
  if (plan.kind === 'reached') {
    return { sections: [{ kind: 'note', tone: 'ok', text: s.alreadyThere }] };
  }
  const { growth } = plan;
  const deposits = growth.deposited - input.current;
  const lead =
    plan.kind === 'deposit'
      ? {
          label: s.depositNeeded,
          value: money(plan.monthlyDeposit),
          hint: s.monthCountHint(formatNumber(plan.months, 0)),
        }
      : { label: s.timeNeeded, value: formatMonths(plan.months) };
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          lead,
          {
            label: s.totalDeposited,
            value: money(growth.deposited),
            hint: deposits > 0 ? s.depositedHint(money(input.current), money(deposits)) : undefined,
          },
          { label: s.interestEarned, value: money(growth.interest) },
          { label: s.finalBalance, value: money(growth.balance) },
        ],
      },
      ...(plan.kind === 'deposit' && plan.monthlyDeposit === 0
        ? [{ kind: 'note' as const, tone: 'ok' as const, text: s.interestAlone }]
        : []),
      yearTable(growth),
    ],
  };
}
