import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type RevenueMonth = { month: number; units: number; revenue: number; cumulative: number };

export type RevenueResult = { months: RevenueMonth[]; total: number; first: number; last: number };

const MAX_AMOUNT = 1e15;

export function projectRevenue({ price, units, growth, months }: Inputs): RevenueResult {
  if (!(price >= 0)) throw new ToolError(s.enterPrice);
  if (!(units >= 0)) throw new ToolError(s.enterUnits);
  if (price > MAX_AMOUNT || units > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(growth > -100 && growth <= 1000)) throw new ToolError(s.enterGrowth);
  if (!(Number.isInteger(months) && months >= 1 && months <= 120)) {
    throw new ToolError(s.enterMonths);
  }
  const factor = 1 + growth / 100;
  const rows: RevenueMonth[] = [];
  let cumulative = 0;
  for (let month = 1; month <= months; month += 1) {
    // Each month from the starting count, not from last month's figure, so errors do not pile up.
    const sold = units * factor ** (month - 1);
    const revenue = sold * price;
    cumulative += revenue;
    rows.push({ month, units: sold, revenue, cumulative });
  }
  if (!(cumulative < 1e21)) throw new ToolError(s.tooLarge);
  return {
    months: rows,
    total: cumulative,
    first: rows[0]?.revenue ?? 0,
    last: rows.at(-1)?.revenue ?? 0,
  };
}

export function revenueReadout(inputs: Inputs): Readout {
  const result = projectRevenue(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const period = s.monthCount(inputs.months);
  return {
    summary: { tone: 'info', text: s.summary(money(result.total), period) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.total, value: money(result.total), hint: s.totalHint(period) },
          { label: s.firstMonth, value: money(result.first) },
          { label: s.lastMonth, value: money(result.last) },
          { label: s.runRate, value: money(result.last * 12), hint: s.runRateHint },
          { label: s.average, value: money(result.total / inputs.months) },
        ],
      },
      ...(inputs.growth !== 0
        ? [{ kind: 'note' as const, tone: 'neutral' as const, text: s.fractionNote }]
        : []),
      {
        kind: 'table',
        title: s.byMonth,
        columns: [s.month, s.unitsColumn, s.revenueColumn, s.cumulativeColumn],
        rows: result.months.map((row) => [
          String(row.month),
          formatNumber(row.units, 1),
          money(row.revenue),
          money(row.cumulative),
        ]),
        numeric: [0, 1, 2, 3],
      },
    ],
  };
}
