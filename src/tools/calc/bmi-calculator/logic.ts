import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Exact by definition (international yard and pound agreement, 1959). */
export const KG_PER_LB = 0.45359237;
export const M_PER_IN = 0.0254;

export type Category = {
  label: string;
  /** Lowest BMI in the category, as published (one decimal). */
  from: number;
};

/** WHO adult categories. A BMI is placed by its value rounded to one decimal. */
export const CATEGORIES: readonly Category[] = [
  { label: s.underweight, from: 0 },
  { label: s.healthy, from: 18.5 },
  { label: s.overweight, from: 25 },
  { label: s.obesity1, from: 30 },
  { label: s.obesity2, from: 35 },
  { label: s.obesity3, from: 40 },
];

export const HEALTHY_LOW = 18.5;
export const HEALTHY_HIGH = 24.9;

export function bmi(kg: number, metres: number): number {
  return kg / (metres * metres);
}

/** The BMI as people see it: one decimal, the figure every category is published in. */
export function roundBmi(value: number): number {
  return Math.round(value * 10) / 10;
}

export function categoryIndex(value: number): number {
  const rounded = roundBmi(value);
  let index = 0;
  CATEGORIES.forEach((category, position) => {
    if (rounded >= category.from) index = position;
  });
  return index;
}

/** Height in metres and weight in kilograms from either unit system, validated. */
export function measurements(options: Options): { kg: number; metres: number } {
  let metres: number;
  let kg: number;
  if (options.units === 'imperial') {
    if (!Number.isFinite(options.heightFt) || !Number.isFinite(options.heightIn)) {
      throw new ToolError(s.enterHeight);
    }
    if (options.heightIn < 0) throw new ToolError(s.negativeInches);
    if (!Number.isFinite(options.weightLb)) throw new ToolError(s.enterWeight);
    metres = (options.heightFt * 12 + options.heightIn) * M_PER_IN;
    kg = options.weightLb * KG_PER_LB;
  } else {
    if (!Number.isFinite(options.heightCm)) throw new ToolError(s.enterHeight);
    if (!Number.isFinite(options.weightKg)) throw new ToolError(s.enterWeight);
    metres = options.heightCm / 100;
    kg = options.weightKg;
  }
  // A hair of tolerance so that the stated limits convert cleanly between units.
  if (metres < 0.4999 || metres > 2.5001) throw new ToolError(s.heightRange);
  if (kg < 1.999 || kg > 500.01) throw new ToolError(s.weightRange);
  return { kg, metres };
}

export function bmiReadout(options: Options): Readout {
  const { kg, metres } = measurements(options);
  const value = bmi(kg, metres);
  const index = categoryIndex(value);
  const category = CATEGORIES[index]?.label ?? '';
  const imperial = options.units === 'imperial';
  const unit = imperial ? s.lb : s.kg;
  const fromKg = (weight: number) => (imperial ? weight / KG_PER_LB : weight);
  const show = (weight: number) => formatNumber(fromKg(weight), imperial ? 0 : 1);
  const weightAt = (target: number) => target * metres * metres;

  const low = weightAt(HEALTHY_LOW);
  const high = weightAt(HEALTHY_HIGH);
  // Follow the category shown, and never ask for a change that rounds to 0.
  const step = imperial ? 1 : 0.1;
  const needed = (weight: number) => formatNumber(Math.max(step, fromKg(weight)), imperial ? 0 : 1);
  const toReach =
    index === 1
      ? s.inRange
      : kg < low
        ? s.gain(needed(low - kg), unit)
        : s.lose(needed(kg - high), unit);

  const tableRows = CATEGORIES.map((entry, position) => {
    const next = CATEGORIES[position + 1];
    const top = next ? roundBmi(next.from - 0.1) : undefined;
    const bmiRange =
      position === 0
        ? s.below(formatFixed(next?.from ?? 0, 1))
        : top === undefined
          ? s.atLeast(formatFixed(entry.from, 1))
          : s.between(formatFixed(entry.from, 1), formatFixed(top, 1));
    const weightRange =
      position === 0
        ? s.below(s.weightValue(show(weightAt(next?.from ?? 0)), unit))
        : top === undefined
          ? s.atLeast(s.weightValue(show(weightAt(entry.from)), unit))
          : s.rangeValue(show(weightAt(entry.from)), show(weightAt(top)), unit);
    return [position === index ? s.you(entry.label) : entry.label, bmiRange, weightRange];
  });

  return {
    summary: {
      tone: index === 1 ? 'ok' : 'warn',
      text: s.summary(formatFixed(roundBmi(value), 1), category),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.bmi, value: formatFixed(roundBmi(value), 1) },
          { label: s.category, value: category },
          { label: s.bmiPrime, value: formatFixed(value / 25, 2), hint: s.bmiPrimeHint },
        ],
      },
      {
        kind: 'rows',
        title: s.healthyRangeTitle,
        rows: [
          { label: s.healthyRange, value: s.rangeValue(show(low), show(high), unit) },
          { label: s.toReach, value: toReach },
        ],
      },
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.columnCategory, s.columnBmi, s.columnWeight],
        rows: tableRows,
      },
      { kind: 'note', tone: 'info', text: s.disclaimer },
    ],
  };
}
