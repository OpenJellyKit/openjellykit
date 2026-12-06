import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type MarginResult = {
  cost: number;
  price: number;
  profit: number;
  /** Profit as a fraction of the price. */
  margin: number;
  /** Profit as a fraction of the cost; null when the cost is zero. */
  markup: number | null;
};

const MAX_AMOUNT = 1e15;
const COMMON_MARGINS = [10, 20, 25, 30, 40, 50, 60];

/** The price, profit, margin and markup that follow from a cost and a price. */
export function fromCostAndPrice(cost: number, price: number): MarginResult {
  const profit = price - cost;
  return {
    cost,
    price,
    profit,
    margin: profit / price,
    markup: cost > 0 ? profit / cost : null,
  };
}

export function calculateMargin(inputs: Inputs): MarginResult {
  const { mode, cost } = inputs;
  if (!(cost >= 0)) throw new ToolError(s.enterCost);
  if (cost > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (mode === 'price') {
    if (!(inputs.price > 0)) throw new ToolError(s.enterPrice);
    if (inputs.price > MAX_AMOUNT) throw new ToolError(s.tooLarge);
    return fromCostAndPrice(cost, inputs.price);
  }
  if (!(cost > 0)) throw new ToolError(s.enterCostAboveZero);
  if (mode === 'margin') {
    const { margin } = inputs;
    if (!(margin < 100)) throw new ToolError(s.enterMargin);
    if (!(margin >= -1000)) throw new ToolError(s.marginTooLow);
    const price = cost / (1 - margin / 100);
    if (!(price <= MAX_AMOUNT * 1e4)) throw new ToolError(s.tooLarge);
    // Report the margin that was asked for, not one recomputed through two roundings.
    return { ...fromCostAndPrice(cost, price), margin: margin / 100 };
  }
  const { markup } = inputs;
  if (!(markup > -100)) throw new ToolError(s.enterMarkup);
  if (!(markup <= 100_000)) throw new ToolError(s.markupTooHigh);
  const price = cost * (1 + markup / 100);
  return { ...fromCostAndPrice(cost, price), markup: markup / 100 };
}

/** Prices that give some common margins on this cost, with the markup each one is. */
export function marginLadder(cost: number): { margin: number; markup: number; price: number }[] {
  return COMMON_MARGINS.map((margin) => {
    const price = cost / (1 - margin / 100);
    return { margin, markup: margin / (100 - margin), price };
  });
}

export function marginReadout(inputs: Inputs): Readout {
  const result = calculateMargin(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const pct = (fraction: number) => s.percent(formatNumber(fraction * 100, 2));
  const losing = result.profit < 0;
  const summary =
    result.markup === null
      ? s.summaryFree(money(result.price))
      : losing
        ? s.summaryLoss(money(result.price), money(-result.profit))
        : s.summaryPrice(money(result.price), pct(result.margin), pct(result.markup));
  return {
    summary: { tone: losing ? 'warn' : 'ok', text: summary },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.sellingPrice, value: money(result.price) },
          { label: losing ? s.lossLabel : s.profit, value: money(Math.abs(result.profit)) },
          { label: s.grossMargin, value: pct(result.margin) },
          result.markup === null
            ? { label: s.markupLabel, value: s.undefinedMarkup, hint: s.undefinedMarkupHint }
            : { label: s.markupLabel, value: pct(result.markup) },
        ],
      },
      ...(result.cost > 0
        ? [
            {
              kind: 'table' as const,
              title: s.priceForMargins,
              columns: [s.marginColumn, s.markupColumn, s.priceColumn, s.profitColumn],
              rows: marginLadder(result.cost).map((row) => [
                s.percent(formatNumber(row.margin, 0)),
                pct(row.markup),
                money(row.price),
                money(row.price - result.cost),
              ]),
              numeric: [0, 1, 2, 3],
            },
          ]
        : []),
    ],
  };
}
