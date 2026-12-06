import { parseRational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Ingredient, Options, Unit } from './options';
import { s } from './strings';

/** Millilitres per volume unit. US customary units are exact by definition from the inch. */
export const ML: Partial<Record<Unit, number>> = {
  ml: 1,
  l: 1000,
  tsp: 4.92892159375,
  tbsp: 14.78676478125,
  flOz: 29.5735295625,
  cup: 236.5882365,
  metricCup: 250,
};

/** Grams per mass unit, exact by definition (1 lb is 453.59237 g). */
export const GRAMS: Partial<Record<Unit, number>> = {
  g: 1,
  kg: 1000,
  oz: 28.349523125,
  lb: 453.59237,
};

/**
 * Grams in one US cup, spooned in and levelled: typical kitchen figures. Liquids follow
 * their density; dry goods vary with how the cup is filled, which the page says.
 */
export const GRAMS_PER_CUP: Record<Ingredient, number> = {
  water: 236.6,
  milk: 244,
  cream: 238,
  flour: 125,
  breadFlour: 127,
  wholeWheatFlour: 120,
  sugar: 200,
  brownSugar: 220,
  powderedSugar: 120,
  butter: 227,
  oil: 218,
  honey: 340,
  mapleSyrup: 315,
  rice: 190,
  oats: 90,
  cocoa: 85,
  salt: 292,
};

export const UNITS: readonly Unit[] = [
  'cup',
  'metricCup',
  'tbsp',
  'tsp',
  'flOz',
  'ml',
  'l',
  'g',
  'kg',
  'oz',
  'lb',
];

const NAMES: Record<Unit, (n: number) => string> = {
  cup: s.nameCup,
  metricCup: s.nameMetricCup,
  tbsp: s.nameTbsp,
  tsp: s.nameTsp,
  flOz: s.nameFlOz,
  ml: s.nameMl,
  l: s.nameL,
  g: s.nameG,
  kg: s.nameKg,
  oz: s.nameOz,
  lb: s.nameLb,
};

const MAX_AMOUNT = 1e6;

export function isVolume(unit: Unit): boolean {
  return ML[unit] !== undefined;
}

/** Grams per millilitre for an ingredient. */
export function density(ingredient: Ingredient): number {
  return GRAMS_PER_CUP[ingredient] / 236.5882365;
}

/** Converts an amount between any two units, through the ingredient's density when needed. */
export function convert(amount: number, from: Unit, to: Unit, ingredient: Ingredient): number {
  const fromMl = ML[from];
  const toMl = ML[to];
  const fromG = GRAMS[from];
  const toG = GRAMS[to];
  if (fromMl !== undefined && toMl !== undefined) return (amount * fromMl) / toMl;
  if (fromG !== undefined && toG !== undefined) return (amount * fromG) / toG;
  const rho = density(ingredient);
  if (fromMl !== undefined && toG !== undefined) return (amount * fromMl * rho) / toG;
  if (fromG !== undefined && toMl !== undefined) return (amount * fromG) / rho / toMl;
  return Number.NaN;
}

export function readAmount(text: string): number {
  if (text.trim() === '') throw new ToolError(s.enterAmount);
  const r = parseRational(text, 40);
  const value = Number(r.num) / Number(r.den);
  if (!(value > 0)) throw new ToolError(s.positiveAmount);
  if (value > MAX_AMOUNT) throw new ToolError(s.tooMuch);
  return value;
}

export function scaleFactor(options: Options): number {
  const { servingsFrom: a, servingsTo: b } = options;
  const ok = (n: number) => Number.isFinite(n) && n > 0 && n <= 10000;
  if (!ok(a) || !ok(b)) throw new ToolError(s.servingsRange);
  return b / a;
}

/** Figures read best with fewer decimals as they grow: 0.25, 12.5, 250. */
export function formatAmount(value: number): string {
  const magnitude = Math.abs(value);
  return formatNumber(value, magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : magnitude >= 0.1 ? 2 : 3);
}

const FRACTIONS: readonly [number, string][] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [1 / 2, '½'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
  [1, ''],
];

/**
 * The nearest amount a measuring cup or spoon set can show: a whole number and an eighth,
 * a quarter or a third. 0.33 is "⅓", 1.5 is "1 ½". Undefined below ⅛ or above 100.
 */
export function kitchenFraction(value: number): string | undefined {
  if (!(value >= 1 / 16) || value > 100) return undefined;
  let whole = Math.floor(value);
  const rest = value - whole;
  let best: [number, string] = [0, ''];
  for (const candidate of FRACTIONS) {
    if (Math.abs(candidate[0] - rest) < Math.abs(best[0] - rest)) best = candidate;
  }
  if (best[0] === 1) {
    whole += 1;
    best = [0, ''];
  }
  if (whole === 0) return best[1];
  return best[1] ? `${whole} ${best[1]}` : String(whole);
}

const KITCHEN_UNITS: ReadonlySet<Unit> = new Set(['cup', 'metricCup', 'tbsp', 'tsp']);

function quantity(value: number, unit: Unit): string {
  // The unit's plural follows the figure shown, so 0.9996 shown as "1" reads "1 cup".
  return s.quantity(formatAmount(value), NAMES[unit](Math.round(value * 1000) / 1000));
}

export function cookingReadout(options: Options): Readout {
  const amount = readAmount(options.amount);
  const factor = scaleFactor(options);
  const scaled = amount * factor;
  const result = convert(scaled, options.from, options.to, options.ingredient);
  const crosses = isVolume(options.from) !== isVolume(options.to);
  const ingredientLabel = s[options.ingredient];

  const fromText = quantity(amount, options.from);
  const toText = quantity(result, options.to);
  const rows: ReadoutRow[] = [];
  if (factor !== 1) {
    rows.push(
      { label: s.factor, value: s.factorValue(formatNumber(factor, 3)) },
      { label: s.scaledAmount, value: quantity(scaled, options.from) },
    );
  }
  const kitchen = KITCHEN_UNITS.has(options.to) ? kitchenFraction(result) : undefined;
  if (crosses) {
    rows.push({
      label: s.density,
      value: s.densityValue(
        formatNumber(GRAMS_PER_CUP[options.ingredient], 1),
        formatNumber(density(options.ingredient), 3),
      ),
    });
  }

  return {
    summary: {
      tone: 'ok',
      text:
        factor === 1
          ? crosses
            ? s.summary(fromText, toText, ingredientLabel)
            : s.summaryPlain(fromText, toText)
          : crosses
            ? s.summary(quantity(scaled, options.from), toText, ingredientLabel)
            : s.summaryPlain(quantity(scaled, options.from), toText),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.result, value: toText },
          ...(kitchen
            ? [
                {
                  label: s.kitchen,
                  // Singular for a fraction below one and for a figure shown as exactly "1".
                  value: s.quantity(
                    kitchen,
                    NAMES[options.to](result < 1 || kitchen === '1' ? 1 : result),
                  ),
                },
              ]
            : []),
        ],
      },
      ...(rows.length > 0 ? [{ kind: 'rows' as const, rows }] : []),
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.columnUnit, s.columnAmount, s.columnKitchen],
        rows: UNITS.filter((unit) => unit !== options.from).map((unit) => {
          const value = convert(scaled, options.from, unit, options.ingredient);
          return [
            s[unit],
            formatAmount(value),
            KITCHEN_UNITS.has(unit) ? (kitchenFraction(value) ?? '') : '',
          ];
        }),
        numeric: [1, 2],
      },
      { kind: 'note', tone: 'info', text: crosses ? s.approxNote : s.sameKind },
    ],
  };
}
