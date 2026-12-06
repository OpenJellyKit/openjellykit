import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type VolumeRow = { units: number; revenue: number; totalCost: number; profit: number };

export type BreakEvenResult = {
  contribution: number;
  /** Contribution as a fraction of the price. */
  ratio: number;
  /** Units at which profit is exactly zero; usually fractional. */
  exactUnits: number;
  /** The smallest whole number of units that does not lose money. */
  units: number;
  /** Revenue at the exact break-even point. */
  revenue: number;
  targetUnits: number;
  targetRevenue: number;
  table: VolumeRow[];
};

const MAX_AMOUNT = 1e15;
const SHARES = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
// Adding zero turns -0 into 0, so a rounded loss of nothing never prints as "-0.00".
const cents = (value: number) => Math.round(value * 100) / 100 + 0;

/**
 * The fewest whole units whose profit is not negative. Floating division can land a hair above a
 * whole number (3 / 0.1 is 30.000000000000004), so a candidate one below the ceiling is checked
 * against the costs before it is rejected.
 */
function wholeUnits(costs: number, contribution: number): number {
  const ceiling = Math.ceil(costs / contribution);
  const slack = Math.max(contribution * 1e-9, costs * Number.EPSILON * 2);
  const covered = (ceiling - 1) * contribution >= costs - slack;
  return ceiling > 0 && covered ? ceiling - 1 : ceiling;
}

export function breakEven({
  fixedCosts,
  price,
  variableCost,
  targetProfit,
}: Inputs): BreakEvenResult {
  if (!(fixedCosts >= 0)) throw new ToolError(s.enterFixed);
  if (!(price > 0)) throw new ToolError(s.enterPrice);
  if (!(variableCost >= 0)) throw new ToolError(s.enterVariable);
  if (!(targetProfit >= 0)) throw new ToolError(s.enterTarget);
  if (Math.max(fixedCosts, price, variableCost, targetProfit) > MAX_AMOUNT) {
    throw new ToolError(s.tooLarge);
  }
  const contribution = price - variableCost;
  if (!(contribution > 0)) throw new ToolError(s.noMargin);

  const exactUnits = fixedCosts / contribution;
  const units = wholeUnits(fixedCosts, contribution);
  const targetUnits = wholeUnits(fixedCosts + targetProfit, contribution);
  if (!(targetUnits * price <= 1e18)) throw new ToolError(s.tooLarge);
  const reference = Math.max(units, 1);
  const table = SHARES.map((share) => {
    const sold = Math.round(reference * share);
    const revenue = sold * price;
    const totalCost = fixedCosts + sold * variableCost;
    return { units: sold, revenue, totalCost, profit: cents(revenue - totalCost) };
  });
  return {
    contribution,
    ratio: contribution / price,
    exactUnits,
    units,
    revenue: exactUnits * price,
    targetUnits,
    targetRevenue: targetUnits * price,
    table,
  };
}

export function breakEvenReadout(inputs: Inputs): Readout {
  const result = breakEven(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const whole = (value: number) => formatNumber(value, 0);
  return {
    summary: { tone: 'info', text: s.summary(whole(result.units), money(result.revenue)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.unitsToBreakEven,
            value: whole(result.units),
            hint:
              Math.abs(result.exactUnits - result.units) < 1e-9 * Math.max(1, result.units)
                ? undefined
                : s.unitsHint(formatNumber(result.exactUnits, 2)),
          },
          { label: s.revenueToBreakEven, value: money(result.revenue) },
          { label: s.contribution, value: money(result.contribution) },
          {
            label: s.contributionRatio,
            value: s.percent(formatNumber(result.ratio * 100, 2)),
          },
        ],
      },
      ...(inputs.targetProfit > 0
        ? [
            {
              kind: 'rows' as const,
              title: s.forTarget,
              rows: [
                { label: s.unitsNeeded, value: whole(result.targetUnits), mono: true },
                { label: s.revenueNeeded, value: money(result.targetRevenue), mono: true },
              ],
            },
          ]
        : []),
      {
        kind: 'table',
        title: s.atVolumes,
        columns: [s.units, s.share, s.revenue, s.totalCost, s.profit],
        rows: result.table.map((row, index) => [
          whole(row.units),
          s.percent(formatNumber((SHARES[index] ?? 0) * 100, 0)),
          money(row.revenue),
          money(row.totalCost),
          money(row.profit),
        ]),
        numeric: [0, 1, 2, 3, 4],
      },
    ],
  };
}
