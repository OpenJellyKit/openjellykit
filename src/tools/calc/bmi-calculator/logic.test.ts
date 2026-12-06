import { describe, expect, it } from 'vitest';
import { bmi, bmiReadout, categoryIndex, CATEGORIES, measurements } from './logic';
import type { Options } from './options';

const metric: Options = {
  units: 'metric',
  heightCm: 175,
  weightKg: 70,
  heightFt: 5,
  heightIn: 9,
  weightLb: 154,
};
const imperial: Options = { ...metric, units: 'imperial' };

function section<K extends string>(options: Options, kind: K) {
  const found = bmiReadout(options).sections.find((entry) => entry.kind === kind);
  if (!found) throw new Error(`no ${kind}`);
  return found;
}

describe('bmi', () => {
  it('matches hand-worked metric values', () => {
    expect(bmi(70, 1.75)).toBeCloseTo(22.857, 3);
    expect(bmiReadout(metric).summary).toEqual({
      tone: 'ok',
      text: 'Your BMI is 22.9: Healthy weight.',
    });
  });

  it('agrees with the 703 imperial formula', () => {
    const { kg, metres } = measurements(imperial);
    expect(bmi(kg, metres)).toBeCloseTo((703.0696 * 154) / 69 ** 2, 3);
    expect(bmiReadout(imperial).summary?.text).toBe('Your BMI is 22.7: Healthy weight.');
  });

  it('gives the healthy range for the height', () => {
    const rows = section(metric, 'rows');
    expect(rows.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '56.7 to 76.3 kg',
      'Already within it',
    ]);
    const heavy = section({ ...metric, weightKg: 90 }, 'rows');
    expect(heavy.kind === 'rows' && heavy.rows[1]?.value).toBe('13.7 kg less');
    const light = section({ ...imperial, weightLb: 110 }, 'rows');
    expect(light.kind === 'rows' && light.rows[0]?.value).toBe('125 to 169 lb');
    expect(light.kind === 'rows' && light.rows[1]?.value).toBe('15 lb more');
  });

  it('places a BMI by its rounded value at every boundary', () => {
    expect(CATEGORIES[categoryIndex(18.44)]?.label).toBe('Underweight');
    expect(CATEGORIES[categoryIndex(18.45)]?.label).toBe('Healthy weight');
    expect(CATEGORIES[categoryIndex(24.94)]?.label).toBe('Healthy weight');
    expect(CATEGORIES[categoryIndex(24.95)]?.label).toBe('Overweight');
    expect(CATEGORIES[categoryIndex(30)]?.label).toBe('Obesity, class I');
    expect(CATEGORIES[categoryIndex(39.9)]?.label).toBe('Obesity, class II');
    expect(CATEGORIES[categoryIndex(80)]?.label).toBe('Obesity, class III');
    expect(CATEGORIES[categoryIndex(0.5)]?.label).toBe('Underweight');
  });

  it('marks the current category in the table', () => {
    const table = section({ ...metric, weightKg: 100 }, 'table');
    if (table.kind !== 'table') throw new Error('table');
    expect(table.rows[3]).toEqual(['Obesity, class I (you)', '30.0 to 34.9', '91.9 to 106.9 kg']);
    expect(table.rows[0]).toEqual(['Underweight', 'below 18.5', 'below 56.7 kg']);
    expect(table.rows[5]).toEqual(['Obesity, class III', '40.0 or more', '122.5 kg or more']);
    expect(bmiReadout({ ...metric, weightKg: 100 }).summary?.tone).toBe('warn');
  });

  it('always carries the disclaimer', () => {
    const note = section(metric, 'note');
    expect(note.kind === 'note' && note.text).toContain('not a diagnosis');
  });

  it('accepts the exact limits in both unit systems', () => {
    expect(() => bmiReadout({ ...metric, heightCm: 50, weightKg: 2 })).not.toThrow();
    expect(() => bmiReadout({ ...metric, heightCm: 250, weightKg: 500 })).not.toThrow();
    expect(() =>
      bmiReadout({ ...imperial, heightFt: 8, heightIn: 2.4, weightLb: 1100 }),
    ).not.toThrow();
  });

  it('refuses impossible measurements with a reason', () => {
    expect(() => bmiReadout({ ...metric, heightCm: Number.NaN })).toThrow('Enter your height.');
    expect(() => bmiReadout({ ...metric, weightKg: Number.NaN })).toThrow('Enter your weight.');
    expect(() => bmiReadout({ ...metric, heightCm: 0 })).toThrow(
      'Height must be between 50 and 250 cm',
    );
    expect(() => bmiReadout({ ...metric, heightCm: 1e308 })).toThrow('Height must be between');
    expect(() => bmiReadout({ ...metric, weightKg: -70 })).toThrow(
      'Weight must be between 2 and 500 kg',
    );
    expect(() => bmiReadout({ ...imperial, heightIn: -3 })).toThrow('Inches cannot be negative.');
    expect(() => bmiReadout({ ...imperial, weightLb: Number.NaN })).toThrow('Enter your weight.');
  });
});

describe('review probes', () => {
  const toReach = (options: Options) => {
    const rows = section(options, 'rows');
    return rows.kind === 'rows' ? rows.rows[1]?.value : undefined;
  };

  it('does not ask a BMI shown as healthy to lose or gain weight', () => {
    // 1.75 m: 76.38 kg is BMI 24.94 (shown 24.9), 56.6 kg is BMI 18.48 (shown 18.5).
    expect(bmiReadout({ ...metric, weightKg: 76.38 }).summary?.text).toContain('Healthy');
    expect(toReach({ ...metric, weightKg: 76.38 })).toBe('Already within it');
    expect(bmiReadout({ ...metric, weightKg: 56.6 }).summary?.text).toContain('Healthy');
    expect(toReach({ ...metric, weightKg: 56.6 })).toBe('Already within it');
  });

  it('never tells someone outside the range to change by 0', () => {
    // 5 ft 9 in: 169 lb is BMI 24.96, shown as 25.0, about 0.4 lb above the healthy range.
    expect(bmiReadout({ ...imperial, weightLb: 169 }).summary?.text).toContain('25.0');
    expect(toReach({ ...imperial, weightLb: 169 })).toBe('1 lb less');
  });

  it('refuses a negative height in feet', () => {
    expect(() => measurements({ ...imperial, heightFt: -3, heightIn: 0 })).toThrow(
      'Height must be between',
    );
  });
});
