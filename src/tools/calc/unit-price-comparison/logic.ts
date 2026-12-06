import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Dimension = 'mass' | 'volume' | 'count';
export type SizeUnit = 'g' | 'kg' | 'oz' | 'lb' | 'ml' | 'l' | 'floz' | 'item';
export type PerUnit = 'auto' | '100g' | 'kg' | 'oz' | 'lb' | '100ml' | 'l' | 'floz' | 'item';

/** Each unit in the base unit of its dimension: grams, millilitres or items. */
export const UNITS: Record<SizeUnit, { dimension: Dimension; base: number; label: string }> = {
  g: { dimension: 'mass', base: 1, label: s.grams },
  kg: { dimension: 'mass', base: 1000, label: s.kilograms },
  oz: { dimension: 'mass', base: 28.349523125, label: s.ounces },
  lb: { dimension: 'mass', base: 453.59237, label: s.pounds },
  ml: { dimension: 'volume', base: 1, label: s.millilitres },
  l: { dimension: 'volume', base: 1000, label: s.litres },
  floz: { dimension: 'volume', base: 29.5735295625, label: s.fluidOunces },
  item: { dimension: 'count', base: 1, label: s.items },
};

export const PER: Record<
  Exclude<PerUnit, 'auto'>,
  { dimension: Dimension; base: number; label: string }
> = {
  '100g': { dimension: 'mass', base: 100, label: s.per100g },
  kg: { dimension: 'mass', base: 1000, label: s.perKg },
  oz: { dimension: 'mass', base: 28.349523125, label: s.perOz },
  lb: { dimension: 'mass', base: 453.59237, label: s.perLb },
  '100ml': { dimension: 'volume', base: 100, label: s.per100ml },
  l: { dimension: 'volume', base: 1000, label: s.perL },
  floz: { dimension: 'volume', base: 29.5735295625, label: s.perFloz },
  item: { dimension: 'count', base: 1, label: s.perItem },
};

const AUTO_PER: Record<Dimension, Exclude<PerUnit, 'auto'>> = {
  mass: 'kg',
  volume: 'l',
  count: 'item',
};

export type Pack = { name: string; price: number; size: number; unit: SizeUnit };

export type PricedPack = Pack & {
  /** Price per display unit. */
  unitPrice: number;
  /** How much dearer per unit than the best pack, in percent. 0 for the best. */
  overBest: number;
};

export type Comparison = {
  per: Exclude<PerUnit, 'auto'>;
  packs: PricedPack[];
  /** Names of the packs with the lowest unit price. */
  best: string[];
};

/** Two unit prices this close are the same price: they differ only by rounding. */
const TIE = 1e-9;

/**
 * A pack takes part when its price and size are both above zero. A pack left at
 * 0, or with a field cleared, is skipped rather than reported as an error.
 */
export function comparePacks(packs: readonly Pack[], per: PerUnit): Comparison {
  const used: Pack[] = [];
  for (const pack of packs) {
    if (pack.price < 0 || pack.size < 0) throw new ToolError(s.negative(pack.name));
    if (pack.price > 0 && pack.size > 0 && Number.isFinite(pack.price * pack.size)) used.push(pack);
  }
  const first = used[0];
  if (!first) throw new ToolError(s.noPacks);
  const dimension = UNITS[first.unit].dimension;
  for (const pack of used) {
    if (UNITS[pack.unit].dimension !== dimension) {
      throw new ToolError(s.mixed(first.name, pack.name), { detail: s.mixedDetail });
    }
  }
  const perKey = per === 'auto' ? AUTO_PER[dimension] : per;
  const target = PER[perKey];
  if (target.dimension !== dimension) {
    throw new ToolError(s.wrongPer, { detail: s.wrongPerDetail });
  }
  const priced = used.map((pack) => ({
    ...pack,
    unitPrice: (pack.price / (pack.size * UNITS[pack.unit].base)) * target.base,
  }));
  const lowest = Math.min(...priced.map((pack) => pack.unitPrice));
  const isBest = (price: number) => (price - lowest) / lowest <= TIE;
  return {
    per: perKey,
    best: priced.filter((pack) => isBest(pack.unitPrice)).map((pack) => pack.name),
    packs: priced.map((pack) => ({
      ...pack,
      overBest: isBest(pack.unitPrice) ? 0 : ((pack.unitPrice - lowest) / lowest) * 100,
    })),
  };
}

/** Enough decimals to tell close unit prices apart without drowning large ones. */
export function formatUnitPrice(value: number): string {
  if (value >= 100) return formatFixed(value, 2);
  if (value >= 1) return formatFixed(value, 3);
  return formatFixed(value, 4);
}

function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return s.and(names.slice(0, -1).join(', '), names[names.length - 1] ?? '');
}

export function unitPriceReadout(packs: readonly Pack[], per: PerUnit): Readout {
  const result = comparePacks(packs, per);
  const unitLabel = PER[result.per].label;
  const [first] = result.packs;
  const single = result.packs.length === 1 && first;
  const summary = single
    ? s.onlyOne(first.name)
    : result.best.length > 1
      ? s.tiedBest(joinNames(result.best))
      : s.bestIs(result.best[0] ?? '');
  const worst = result.packs.reduce((a, b) => (b.overBest > a.overBest ? b : a));
  const sections: Readout['sections'] = [
    {
      kind: 'stats',
      stats: result.packs.map((pack) => ({
        label: s.packPer(pack.name, unitLabel),
        value: formatUnitPrice(pack.unitPrice),
        hint: s.sizeValue(formatNumber(pack.size, 3), UNITS[pack.unit].label),
      })),
    },
    {
      kind: 'table',
      title: s.comparison,
      columns: [s.packColumn, s.priceColumn, s.sizeColumn, s.perColumn(unitLabel), s.versusBest],
      numeric: [1, 3],
      rows: result.packs.map((pack) => [
        pack.name,
        formatFixed(pack.price, 2),
        s.sizeValue(formatNumber(pack.size, 3), UNITS[pack.unit].label),
        formatUnitPrice(pack.unitPrice),
        pack.overBest === 0 ? s.best : s.more(formatNumber(pack.overBest, 1)),
      ]),
    },
  ];
  if (!single && result.best.length === 1 && worst.overBest > 0) {
    // Saving relative to the dearer pack: (worst − best) ÷ worst.
    const saving = (1 - 1 / (1 + worst.overBest / 100)) * 100;
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.saving(result.best[0] ?? '', formatNumber(saving, 1), worst.name),
    });
  }
  return { summary: { tone: single ? 'neutral' : 'ok', text: summary }, sections };
}

/** The four packs of the form, in order. */
export function packsFromOptions(values: Options): Pack[] {
  return [
    { name: 'A', price: values.aPrice, size: values.aSize, unit: values.aUnit },
    { name: 'B', price: values.bPrice, size: values.bSize, unit: values.bUnit },
    { name: 'C', price: values.cPrice, size: values.cSize, unit: values.cUnit },
    { name: 'D', price: values.dPrice, size: values.dSize, unit: values.dUnit },
  ];
}
