import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { ACTIVITY_LABELS, type Options } from './options';
import { s } from './strings';

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;
/** The usual rule of thumb for the energy in a kilogram of body fat. */
export const KCAL_PER_KG = 7700;
export const KJ_PER_KCAL = 4.184;

export type Activity = keyof typeof ACTIVITY_LABELS;
export type Goal = Options['goal'];

/** Standard physical activity multipliers applied to the resting rate. */
export const ACTIVITY_FACTORS: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  extra: 1.9,
};

/** Kilograms a week: negative to lose. */
export const GOAL_KG_PER_WEEK: Record<Goal, number> = {
  maintain: 0,
  'lose-0.25': -0.25,
  'lose-0.5': -0.5,
  'lose-0.75': -0.75,
  'gain-0.25': 0.25,
  'gain-0.5': 0.5,
};

/** Mifflin-St Jeor (1990): resting energy in kcal a day. */
export function mifflinStJeor(sex: 'male' | 'female', kg: number, cm: number, age: number) {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function bodyMeasurements(options: Options): { kg: number; cm: number } {
  let cm: number;
  let kg: number;
  if (options.units === 'imperial') {
    if (!Number.isFinite(options.heightFt) || !Number.isFinite(options.heightIn)) {
      throw new ToolError(s.enterHeight);
    }
    if (options.heightIn < 0) throw new ToolError(s.negativeInches);
    if (!Number.isFinite(options.weightLb)) throw new ToolError(s.enterWeight);
    cm = (options.heightFt * 12 + options.heightIn) * CM_PER_IN;
    kg = options.weightLb * KG_PER_LB;
  } else {
    if (!Number.isFinite(options.heightCm)) throw new ToolError(s.enterHeight);
    if (!Number.isFinite(options.weightKg)) throw new ToolError(s.enterWeight);
    cm = options.heightCm;
    kg = options.weightKg;
  }
  if (cm < 99.99 || cm > 250.01) throw new ToolError(s.heightRange);
  if (kg < 24.99 || kg > 400.01) throw new ToolError(s.weightRange);
  return { kg, cm };
}

export type Energy = { bmr: number; maintenance: number; target: number; floor: number };

export function dailyEnergy(options: Options): Energy {
  if (!Number.isFinite(options.age)) throw new ToolError(s.enterAge);
  if (options.age < 18 || options.age > 100) throw new ToolError(s.adultsOnly);
  const { kg, cm } = bodyMeasurements(options);
  const bmr = mifflinStJeor(options.sex, kg, cm, options.age);
  const maintenance = bmr * ACTIVITY_FACTORS[options.activity];
  const target = maintenance + (GOAL_KG_PER_WEEK[options.goal] * KCAL_PER_KG) / 7;
  if (target <= 0) throw new ToolError(s.goalTooSteep);
  return { bmr, maintenance, target, floor: options.sex === 'male' ? 1500 : 1200 };
}

const kcal = (value: number) => formatNumber(Math.round(value), 0);

export function calorieReadout(options: Options): Readout {
  const energy = dailyEnergy(options);
  const maintaining = options.goal === 'maintain';
  const bmr = energy.bmr;
  const rows = (Object.keys(ACTIVITY_FACTORS) as Activity[]).map((activity) => {
    const label = ACTIVITY_LABELS[activity];
    return [
      activity === options.activity ? s.you(label) : label,
      formatNumber(ACTIVITY_FACTORS[activity], 3),
      kcal(bmr * ACTIVITY_FACTORS[activity]),
    ];
  });

  return {
    summary: {
      tone: energy.target < energy.floor ? 'warn' : 'ok',
      text: s.summary(kcal(energy.target), maintaining ? s.maintainPhrase : s.goalPhrase),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: maintaining ? s.maintenance : s.target,
            value: s.kcalPerDay(kcal(energy.target)),
            hint: s.kj(formatNumber(Math.round(energy.target * KJ_PER_KCAL), 0)),
          },
          ...(maintaining
            ? []
            : [{ label: s.maintenance, value: s.kcalPerDay(kcal(energy.maintenance)) }]),
          {
            label: s.bmr,
            value: s.kcalPerDay(kcal(bmr)),
            hint: s.kj(formatNumber(Math.round(bmr * KJ_PER_KCAL), 0)),
          },
        ],
      },
      ...(energy.target < energy.floor
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.belowFloor(kcal(energy.floor)) }]
        : []),
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.columnActivity, s.columnFactor, s.columnCalories],
        rows,
        numeric: [1, 2],
      },
      { kind: 'note', tone: 'info', text: s.disclaimer },
    ],
  };
}
