import { breakEvenRoas, solveRatio } from '@/engines/ad-metrics';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type RoasResult = {
  /** Revenue per unit of spend. */
  roas: number;
  /** The ROAS at which profit on sales exactly covers the spend. */
  breakEven: number;
  /** Revenue that would exactly cover the spend at this margin. */
  breakEvenRevenue: number;
  /** Revenue × margin − spend. Negative is a loss. */
  profit: number;
};

export function calculateRoas({ revenue, spend, margin }: Inputs): RoasResult {
  if (!Number.isFinite(revenue) || revenue < 0) throw new ToolError(s.enterRevenue);
  if (!Number.isFinite(spend) || spend <= 0) throw new ToolError(s.enterSpend);
  if (!Number.isFinite(margin) || margin <= 0 || margin > 100) throw new ToolError(s.enterMargin);
  const { rate: roas } = solveRatio('rate', { rate: 0, numerator: revenue, denominator: spend }, 1);
  const fraction = margin / 100;
  const breakEven = breakEvenRoas(fraction);
  return {
    roas,
    breakEven,
    breakEvenRevenue: spend * breakEven,
    profit: revenue * fraction - spend,
  };
}

export function roasReadout(inputs: Inputs): Readout {
  const result = calculateRoas(inputs);
  const roas = s.times(formatNumber(result.roas, 2));
  const breakEven = s.times(formatNumber(result.breakEven, 2));
  // Compare on the money, not the rounded ratios, so the verdict matches the profit line.
  // `|| 0` turns the -0 that rounding a tiny loss gives into 0, which prints without a sign.
  const profitCents = Math.round(result.profit * 100) || 0;
  const summary =
    profitCents > 0
      ? { tone: 'ok' as const, text: s.summaryProfit(roas, breakEven) }
      : profitCents < 0
        ? { tone: 'warn' as const, text: s.summaryLoss(roas, breakEven) }
        : { tone: 'neutral' as const, text: s.summaryEven(roas) };
  const revenue = formatFixed(inputs.revenue, 2);
  const spend = formatFixed(inputs.spend, 2);
  // Print the rounded cents so a loss that rounds away does not show as "Loss 0.00" or "-0.00".
  const profit = formatFixed(profitCents / 100, 2);
  return {
    summary,
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.roas, value: s.ratio(formatNumber(result.roas, 2)) },
          { label: s.roasPercent, value: s.percent(formatNumber(result.roas * 100, 2)) },
          { label: s.breakEven, value: breakEven, hint: s.breakEvenHint },
          {
            label: profitCents < 0 ? s.loss : s.profit,
            value: formatFixed(Math.abs(profitCents) / 100, 2),
          },
        ],
      },
      {
        kind: 'rows',
        title: s.working,
        rows: [
          {
            label: s.formula,
            value: s.formulaValue(revenue, spend, formatNumber(result.roas, 4)),
            mono: true,
            copy: true,
          },
          {
            label: s.profitFormula,
            value: s.profitFormulaValue(revenue, formatNumber(inputs.margin, 4), spend, profit),
            mono: true,
          },
          { label: s.breakEvenRevenue, value: formatFixed(result.breakEvenRevenue, 2), mono: true },
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.attributionNote },
    ],
  };
}
