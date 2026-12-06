import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Exact by definition. */
export const CM_PER_IN = 2.54;
export const KG_PER_LB = 0.45359237;

export type Sex = Inputs['sex'];

/** Measurements in inches (circumferences, height) and kilograms. */
export type Measurements = {
  sex: Sex;
  height: number;
  neck: number;
  waist: number;
  hip: number;
  /** 0 when not given. */
  kg: number;
};

/**
 * The US Navy circumference equations (Hodgdon and Beckett, 1984), in inches.
 * Returns a percentage of body weight.
 */
export function navyBodyFat({ sex, height, neck, waist, hip }: Omit<Measurements, 'kg'>): number {
  if (sex === 'female') {
    return 163.205 * Math.log10(waist + hip - neck) - 97.684 * Math.log10(height) - 78.387;
  }
  return 86.01 * Math.log10(waist - neck) - 70.041 * Math.log10(height) + 36.76;
}

// A centimetre of slack so the imperial limits on the form convert cleanly.
const SLACK = 1;

function inRangeCm(cm: number, min: number, max: number, message: string): void {
  if (cm < min - SLACK || cm > max + SLACK) throw new ToolError(message);
}

export function measurements(inputs: Inputs): Measurements {
  const imperial = inputs.units === 'imperial';
  const female = inputs.sex === 'female';
  const raw = imperial
    ? [
        inputs.heightFt * 12 + inputs.heightIn,
        inputs.neckIn,
        inputs.waistIn,
        female ? inputs.hipIn : 0,
        inputs.weightLb,
      ]
    : [inputs.heightCm, inputs.neckCm, inputs.waistCm, female ? inputs.hipCm : 0, inputs.weightKg];
  if (raw.some((value) => !Number.isFinite(value))) throw new ToolError(s.enterAll);
  if (imperial && inputs.heightIn < 0) throw new ToolError(s.heightRange);
  const [height = 0, neck = 0, waist = 0, hip = 0, weight = 0] = raw;
  const toCm = (value: number) => (imperial ? value * CM_PER_IN : value);
  inRangeCm(toCm(height), 120, 230, s.heightRange);
  inRangeCm(toCm(neck), 20, 70, s.neckRange);
  inRangeCm(toCm(waist), 40, 200, s.waistRange);
  if (female) inRangeCm(toCm(hip), 50, 200, s.hipRange);
  const kg = imperial ? weight * KG_PER_LB : weight;
  if (kg !== 0 && (kg < 25 - 0.1 || kg > 300 + 0.5)) throw new ToolError(s.weightRange);
  const toIn = (value: number) => (imperial ? value : value / CM_PER_IN);
  return {
    sex: inputs.sex,
    height: toIn(height),
    neck: toIn(neck),
    waist: toIn(waist),
    hip: toIn(hip),
    kg,
  };
}

type Band = { label: string; from: number };

/** American Council on Exercise categories, by sex. Each starts at `from` percent. */
export const BANDS: Record<Sex, readonly Band[]> = {
  male: [
    { label: s.belowEssential, from: 0 },
    { label: s.essential, from: 2 },
    { label: s.athletes, from: 6 },
    { label: s.fitness, from: 14 },
    { label: s.average, from: 18 },
    { label: s.obese, from: 25 },
  ],
  female: [
    { label: s.belowEssential, from: 0 },
    { label: s.essential, from: 10 },
    { label: s.athletes, from: 14 },
    { label: s.fitness, from: 21 },
    { label: s.average, from: 25 },
    { label: s.obese, from: 32 },
  ],
};

/** The band of a percentage, placed by its value rounded to one decimal. */
export function bandIndex(sex: Sex, percent: number): number {
  const rounded = Math.round(percent * 10) / 10;
  let index = 0;
  BANDS[sex].forEach((band, position) => {
    if (rounded >= band.from) index = position;
  });
  return index;
}

export function calculate(inputs: Inputs): Readout {
  const m = measurements(inputs);
  if (m.sex === 'male' ? m.waist <= m.neck : m.waist + m.hip <= m.neck) {
    throw new ToolError(s.waistBelowNeck);
  }
  const percent = navyBodyFat(m);
  if (!Number.isFinite(percent) || percent < 2 || percent > 70) {
    throw new ToolError(s.outOfRange(Number.isFinite(percent) ? formatFixed(percent, 1) : '?'));
  }
  const bands = BANDS[m.sex];
  const index = bandIndex(m.sex, percent);
  const category = bands[index]?.label ?? '';
  const shown = formatFixed(percent, 1);

  const stats = [
    { label: s.bodyFat, value: s.percent(shown) },
    { label: s.category, value: category },
  ];
  if (m.kg > 0) {
    const imperial = inputs.units === 'imperial';
    const unit = imperial ? s.lb : s.kg;
    const show = (kg: number) => formatNumber(imperial ? kg / KG_PER_LB : kg, 1);
    const fat = (m.kg * percent) / 100;
    stats.push(
      { label: s.fatMass, value: s.mass(show(fat), unit) },
      { label: s.leanMass, value: s.mass(show(m.kg - fat), unit) },
    );
  }

  const rows = bands.slice(1).map((band, offset) => {
    const position = offset + 1;
    const next = bands[position + 1];
    const range = next
      ? s.between(String(band.from), String(next.from - 1))
      : s.atLeast(String(band.from));
    return [position === index ? s.you(band.label) : band.label, range];
  });
  const first = bands[1];
  if (first) {
    rows.unshift([
      index === 0 ? s.you(s.belowEssential) : s.belowEssential,
      s.below(String(first.from)),
    ]);
  }

  return {
    summary: {
      tone: index === 0 || index === bands.length - 1 ? 'warn' : 'ok',
      text: s.summary(shown, category),
    },
    sections: [
      { kind: 'stats', stats },
      {
        kind: 'table',
        title: s.tableTitle(m.sex === 'male' ? s.male : s.female),
        columns: [s.columnCategory, s.columnRange],
        rows,
      },
      { kind: 'note', tone: 'info', text: s.disclaimer },
    ],
  };
}
