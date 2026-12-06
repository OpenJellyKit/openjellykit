import { decimalSum } from '@/engines/decimal-numbers';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { ASSET_KEYS, fields, LIABILITY_KEYS, type Inputs } from './options';
import { s } from './strings';

export type Item = {
  key: keyof Inputs;
  label: string;
  amount: number;
  /** Fraction of its own group's total; 0 when the group is empty. */
  share: number;
};

export type NetWorthResult = {
  assets: Item[];
  liabilities: Item[];
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  /** Liabilities ÷ assets, or null when there are no assets to divide by. */
  debtToAsset: number | null;
  liquid: number;
  propertyEquity: number;
  nonMortgageDebt: number;
};

/** Beyond this, sums of several amounts stop being exact to the cent. */
const MAX_AMOUNT = 1e13;

function group(inputs: Inputs, keys: readonly (keyof Inputs)[]): { items: Item[]; total: number } {
  const items = keys.map((key) => {
    const amount = inputs[key];
    const label = fields[key].label;
    if (!(amount >= 0)) throw new ToolError(s.enterAmount(label));
    if (amount > MAX_AMOUNT) throw new ToolError(s.tooLarge(label));
    return { key, label, amount, share: 0 };
  });
  const total = decimalSum(items.map((item) => item.amount));
  for (const item of items) item.share = total > 0 ? item.amount / total : 0;
  return { items, total };
}

export function netWorth(inputs: Inputs): NetWorthResult {
  const assets = group(inputs, ASSET_KEYS);
  const liabilities = group(inputs, LIABILITY_KEYS);
  return {
    assets: assets.items,
    liabilities: liabilities.items,
    totalAssets: assets.total,
    totalLiabilities: liabilities.total,
    netWorth: decimalSum([assets.total, -liabilities.total]),
    debtToAsset: assets.total > 0 ? liabilities.total / assets.total : null,
    liquid: decimalSum([inputs.cash, inputs.investments]),
    propertyEquity: decimalSum([inputs.property, -inputs.mortgage]),
    nonMortgageDebt: decimalSum([
      inputs.vehicleLoans,
      inputs.studentLoans,
      inputs.creditCards,
      inputs.otherDebts,
    ]),
  };
}

// Adding zero turns -0 into 0, so nothing ever prints as "-0.00".
export const money = (value: number) => formatFixed(value + 0, 2);
export const percent = (fraction: number) => s.percent(formatNumber(fraction * 100, 1));

function breakdown(title: string, items: Item[]): ReadoutSection {
  const entered = items.filter((item) => item.amount > 0);
  if (entered.length === 0) return { kind: 'rows', title, rows: [{ label: s.nothing, value: '' }] };
  return {
    kind: 'table',
    title,
    columns: [s.item, s.amount, s.share],
    rows: entered.map((item) => [item.label, money(item.amount), percent(item.share)]),
    numeric: [1, 2],
  };
}

export function netWorthReadout(inputs: Inputs): Readout {
  const r = netWorth(inputs);
  const summary =
    r.totalAssets === 0 && r.totalLiabilities === 0
      ? { tone: 'neutral' as const, text: s.empty }
      : r.netWorth > 0
        ? { tone: 'ok' as const, text: s.positive(money(r.netWorth)) }
        : r.netWorth < 0
          ? { tone: 'warn' as const, text: s.negative(money(-r.netWorth)) }
          : { tone: 'neutral' as const, text: s.zero };
  return {
    summary,
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.netWorth, value: money(r.netWorth) },
          { label: s.totalAssets, value: money(r.totalAssets) },
          { label: s.totalLiabilities, value: money(r.totalLiabilities) },
          {
            label: s.debtToAsset,
            value: r.debtToAsset === null ? s.noAssets : percent(r.debtToAsset),
            hint: s.debtToAssetHint,
          },
        ],
      },
      breakdown(s.assetsTitle, r.assets),
      breakdown(s.liabilitiesTitle, r.liabilities),
      {
        kind: 'rows',
        title: s.figures,
        rows: [
          { label: s.liquid, value: money(r.liquid), mono: true },
          { label: s.homeEquity, value: money(r.propertyEquity), mono: true },
          { label: s.nonMortgage, value: money(r.nonMortgageDebt), mono: true },
        ],
      },
    ],
  };
}

export type Bar = { key: string; label: string; width: number };

/**
 * Bar lengths for the breakdown chart, as fractions of the larger of the two totals, so that
 * assets and liabilities are drawn to one scale. Items of zero are left out.
 */
export function bars(result: NetWorthResult): { assets: Bar[]; liabilities: Bar[] } {
  const scale = Math.max(result.totalAssets, result.totalLiabilities);
  const toBars = (items: Item[]) =>
    items
      .filter((item) => item.amount > 0)
      .map((item) => ({
        key: item.key,
        label: s.barLabel(item.label, money(item.amount), percent(item.share)),
        width: scale > 0 ? item.amount / scale : 0,
      }));
  return { assets: toBars(result.assets), liabilities: toBars(result.liabilities) };
}
