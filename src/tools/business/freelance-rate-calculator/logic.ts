import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type RateResult = {
  profit: number;
  tax: number;
  revenue: number;
  billableHours: number;
  billableDays: number;
  hourly: number;
  daily: number;
  weekly: number;
};

const MAX_AMOUNT = 1e15;

export function freelanceRate(inputs: Inputs): RateResult {
  const { income, expenses, taxRate, weeksOff, daysPerWeek, hoursPerDay, billable } = inputs;
  if (!(income >= 0)) throw new ToolError(s.enterIncome);
  if (!(expenses >= 0)) throw new ToolError(s.enterExpenses);
  if (income > MAX_AMOUNT || expenses > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (income + expenses === 0) throw new ToolError(s.enterSomething);
  if (!(taxRate >= 0 && taxRate <= 95)) throw new ToolError(s.enterTax);
  if (!(weeksOff >= 0 && weeksOff <= 51)) throw new ToolError(s.enterWeeks);
  if (!(daysPerWeek >= 0.5 && daysPerWeek <= 7)) throw new ToolError(s.enterDays);
  if (!(hoursPerDay >= 0.5 && hoursPerDay <= 24)) throw new ToolError(s.enterHours);
  if (!(billable > 0 && billable <= 100)) throw new ToolError(s.enterBillable);

  // Tax is charged on profit, so the profit has to be grossed up for the tax to leave the goal.
  const profit = income / (1 - taxRate / 100);
  const revenue = profit + expenses;
  const billableHours = (52 - weeksOff) * daysPerWeek * hoursPerDay * (billable / 100);
  const hourly = revenue / billableHours;
  return {
    profit,
    tax: profit - income,
    revenue,
    billableHours,
    billableDays: billableHours / hoursPerDay,
    hourly,
    daily: hourly * hoursPerDay,
    weekly: hourly * hoursPerDay * daysPerWeek,
  };
}

export function freelanceReadout(inputs: Inputs): Readout {
  const result = freelanceRate(inputs);
  const money = (value: number) => formatFixed(value, 2);
  return {
    summary: { tone: 'info', text: s.summary(money(result.hourly), money(result.daily)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.hourly, value: money(result.hourly) },
          {
            label: s.daily,
            value: money(result.daily),
            hint: s.dailyHint(formatNumber(inputs.hoursPerDay, 2)),
          },
          { label: s.weekly, value: money(result.weekly), hint: s.weeklyHint },
        ],
      },
      {
        kind: 'rows',
        title: s.working,
        rows: [
          { label: s.profitNeeded, value: money(result.profit), mono: true },
          { label: s.taxDue, value: money(result.tax), mono: true },
          { label: s.revenueNeeded, value: money(result.revenue), mono: true },
          {
            label: s.billableHours,
            value: s.hoursValue(formatNumber(result.billableHours, 1)),
            mono: true,
          },
          {
            label: s.billableDays,
            value: s.daysValue(formatNumber(result.billableDays, 1)),
            mono: true,
          },
        ],
      },
    ],
  };
}
