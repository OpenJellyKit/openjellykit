import { describe, expect, it } from 'vitest';
import { calorieReadout, dailyEnergy, mifflinStJeor } from './logic';
import type { Options } from './options';

const man: Options = {
  units: 'metric',
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 80,
  heightFt: 5,
  heightIn: 11,
  weightLb: 176,
  activity: 'moderate',
  goal: 'maintain',
};
const woman: Options = {
  ...man,
  sex: 'female',
  age: 25,
  heightCm: 165,
  weightKg: 60,
  activity: 'sedentary',
};

function stats(options: Options) {
  const first = calorieReadout(options).sections[0];
  if (first?.kind !== 'stats') throw new Error('stats');
  return first.stats.map((stat) => [stat.label, stat.value]);
}

describe('mifflinStJeor', () => {
  it('matches hand-worked values', () => {
    expect(mifflinStJeor('male', 80, 180, 30)).toBe(1780);
    expect(mifflinStJeor('female', 60, 165, 25)).toBe(1345.25);
  });
});

describe('dailyEnergy', () => {
  it('multiplies by the activity factor', () => {
    expect(dailyEnergy(man).maintenance).toBeCloseTo(2759, 6);
    expect(dailyEnergy(woman).maintenance).toBeCloseTo(1614.3, 6);
  });

  it('applies the weekly goal at 7,700 kcal per kilogram', () => {
    expect(dailyEnergy({ ...man, goal: 'lose-0.5' }).target).toBeCloseTo(2209, 6);
    expect(dailyEnergy({ ...man, goal: 'gain-0.25' }).target).toBeCloseTo(3034, 6);
    expect(dailyEnergy({ ...man, goal: 'lose-0.75' }).target).toBeCloseTo(1934, 6);
  });

  it('converts imperial input exactly', () => {
    const imperial = dailyEnergy({
      ...man,
      units: 'imperial',
      heightFt: 5,
      heightIn: 11,
      weightLb: 176,
    });
    // 71 in = 180.34 cm, 176 lb = 79.8323 kg.
    expect(imperial.bmr).toBeCloseTo(10 * 79.83225712 + 6.25 * 180.34 - 150 + 5, 6);
  });

  it('refuses ages and sizes the formula was not made for', () => {
    expect(() => dailyEnergy({ ...man, age: 17 })).toThrow(
      'This formula is for adults aged 18 to 100.',
    );
    expect(() => dailyEnergy({ ...man, age: Number.NaN })).toThrow('Enter your age.');
    expect(() => dailyEnergy({ ...man, heightCm: 99 })).toThrow(
      'Height must be between 100 and 250 cm',
    );
    expect(() => dailyEnergy({ ...man, weightKg: 401 })).toThrow(
      'Weight must be between 25 and 400 kg',
    );
    expect(() => dailyEnergy({ ...man, weightKg: Number.NaN })).toThrow('Enter your weight.');
    expect(() => dailyEnergy({ ...man, units: 'imperial', heightIn: -1 })).toThrow(
      'Inches cannot be negative.',
    );
    expect(() => dailyEnergy({ ...man, units: 'imperial', heightFt: Number.NaN })).toThrow(
      'Enter your height.',
    );
  });

  it('accepts the stated limits', () => {
    expect(() => dailyEnergy({ ...man, age: 18, heightCm: 100, weightKg: 25 })).not.toThrow();
    expect(() => dailyEnergy({ ...man, age: 100, heightCm: 250, weightKg: 400 })).not.toThrow();
  });
});

describe('calorieReadout', () => {
  it('leads with maintenance when keeping weight', () => {
    expect(stats(man)).toEqual([
      ['Maintenance (TDEE)', '2,759 kcal'],
      ['Resting (BMR)', '1,780 kcal'],
    ]);
    expect(calorieReadout(man).summary?.text).toBe('About 2,759 kcal a day to keep your weight.');
  });

  it('leads with the goal target otherwise', () => {
    expect(stats({ ...man, goal: 'lose-0.5' })[0]).toEqual([
      'Calories for your goal',
      '2,209 kcal',
    ]);
  });

  it('warns below the usual floor', () => {
    const readout = calorieReadout({ ...woman, goal: 'lose-0.75' });
    expect(readout.summary?.tone).toBe('warn');
    expect(
      readout.sections.some(
        (section) => section.kind === 'note' && section.text.includes('1,200 kcal'),
      ),
    ).toBe(true);
  });

  it('marks the chosen activity in the table', () => {
    const table = calorieReadout(man).sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[2]).toEqual([
      'Moderate: exercise 3 to 5 days a week (you)',
      '1.55',
      '2,759',
    ]);
  });
});

describe('review probes', () => {
  it('never offers a negative calorie target', () => {
    // BMR 214 kcal, maintenance 257 kcal: losing 0.75 kg a week would need −568 kcal a day.
    const tiny: Options = {
      ...woman,
      age: 100,
      heightCm: 100,
      weightKg: 25,
      activity: 'sedentary',
      goal: 'lose-0.75',
    };
    expect(() => calorieReadout(tiny)).toThrow('Choose a slower goal');
    expect(calorieReadout({ ...tiny, goal: 'maintain' }).summary?.text).toBe(
      'About 257 kcal a day to keep your weight.',
    );
  });
});
