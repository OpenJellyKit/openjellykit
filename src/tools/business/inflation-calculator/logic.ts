import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type InflationRow = { year: number; cost: number; realValue: number };

export type InflationResult = {
  /** Price level after the period, relative to 1 today. */
  factor: number;
  futureCost: number;
  realValue: number;
  /** Share of purchasing power lost, as a fraction (negative under deflation). */
  powerLost: number;
  /** Cumulative price change, as a fraction. */
  cumulative: number;
  rows: InflationRow[];
};

const MAX_AMOUNT = 1e15;

export function projectInflation({ amount, rate, years }: Inputs): InflationResult {
  if (!(amount > 0)) throw new ToolError(s.enterAmount);
  if (amount > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!Number.isFinite(rate)) throw new ToolError(s.enterRate);
  if (rate <= -100) throw new ToolError(s.rateTooLow);
  if (rate > 1000) throw new ToolError(s.rateTooHigh);
  if (!(years > 0)) throw new ToolError(s.enterYears);
  if (years > 100) throw new ToolError(s.tooManyYears);

  const growth = 1 + rate / 100;
  const factor = growth ** years;
  const futureCost = amount * factor;
  // Past about 1e21 the figures print in exponent form and stop meaning anything as money.
  // Deep deflation blows up the real value the same way.
  if (!(futureCost < 1e21) || !(amount / factor < 1e21)) throw new ToolError(s.tooLarge);
  const rows: InflationRow[] = [];
  for (let year = 1; year <= Math.floor(years); year += 1) {
    const level = growth ** year;
    rows.push({ year, cost: amount * level, realValue: amount / level });
  }
  return {
    factor,
    futureCost,
    realValue: amount / factor,
    powerLost: 1 - 1 / factor,
    cumulative: factor - 1,
    rows,
  };
}

export function inflationReadout(inputs: Inputs): Readout {
  const result = projectInflation(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const pct = (fraction: number) => s.percent(formatNumber(fraction * 100, 2));
  const period = s.yearCount(inputs.years);
  return {
    summary: {
      tone: 'info',
      text: s.summary(money(inputs.amount), money(result.futureCost), period),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.futureCost, value: money(result.futureCost), hint: s.futureCostHint(period) },
          { label: s.realValue, value: money(result.realValue), hint: s.realValueHint(period) },
          {
            label: result.powerLost >= 0 ? s.purchasingPowerLost : s.purchasingPowerGained,
            value: pct(Math.abs(result.powerLost)),
          },
          { label: s.cumulative, value: pct(result.cumulative) },
        ],
      },
      ...(Number.isInteger(inputs.years)
        ? []
        : [{ kind: 'note' as const, tone: 'neutral' as const, text: s.partYearNote }]),
      {
        kind: 'table',
        title: s.byYear,
        columns: [s.year, s.priceLevel, s.value],
        rows: result.rows.map((row) => [String(row.year), money(row.cost), money(row.realValue)]),
        numeric: [0, 1, 2],
      },
    ],
  };
}
