import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { bandIndex, calculate, measurements, navyBodyFat } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const imperialMale: Inputs = {
  ...base,
  units: 'imperial',
  heightFt: 5,
  heightIn: 10,
  neckIn: 15,
  waistIn: 34,
  weightLb: 180,
};
const imperialFemale: Inputs = {
  ...imperialMale,
  sex: 'female',
  heightFt: 5,
  heightIn: 4,
  neckIn: 13,
  waistIn: 30,
  hipIn: 38,
  weightLb: 140,
};
const stat = (inputs: Inputs, index: number) => {
  const section = calculate(inputs).sections[0];
  return section?.kind === 'stats' ? section.stats[index]?.value : undefined;
};

describe('navyBodyFat', () => {
  it('matches hand-worked values of the published equations', () => {
    // 86.010 × log10(19) − 70.041 × log10(70) + 36.76
    expect(navyBodyFat({ sex: 'male', height: 70, neck: 15, waist: 34, hip: 0 })).toBeCloseTo(
      17.513,
      3,
    );
    // 163.205 × log10(55) − 97.684 × log10(64) − 78.387
    expect(navyBodyFat({ sex: 'female', height: 64, neck: 13, waist: 30, hip: 38 })).toBeCloseTo(
      29.214,
      3,
    );
  });

  it('gives the same answer in centimetres and inches', () => {
    const metric = measurements({
      ...base,
      heightCm: 70 * 2.54,
      neckCm: 15 * 2.54,
      waistCm: 34 * 2.54,
    });
    expect(navyBodyFat(metric)).toBeCloseTo(17.513, 3);
  });
});

describe('calculate', () => {
  it('reports the percentage, the category and the masses', () => {
    expect(calculate(imperialMale).summary?.text).toBe('About 17.5% body fat: Fitness.');
    expect(stat(imperialMale, 2)).toBe('31.5 lb');
    expect(stat(imperialMale, 3)).toBe('148.5 lb');
    expect(calculate(imperialFemale).summary?.text).toBe('About 29.2% body fat: Average.');
  });

  it('leaves out the masses when no weight is given', () => {
    const section = calculate({ ...imperialMale, weightLb: 0 }).sections[0];
    expect(section?.kind === 'stats' && section.stats).toHaveLength(2);
  });

  it('marks the person’s band in the table, by sex', () => {
    const table = calculate(imperialFemale).sections[1];
    expect(table?.kind === 'table' && table.title).toBe('Categories for female adults (ACE)');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['Below essential fat', 'below 10%'],
      ['Essential fat', '10 to 13%'],
      ['Athletes', '14 to 20%'],
      ['Fitness', '21 to 24%'],
      ['Average (you)', '25 to 31%'],
      ['Obese', '32% or more'],
    ]);
  });

  it('places band boundaries by the rounded value', () => {
    expect(bandIndex('male', 13.96)).toBe(3);
    expect(bandIndex('male', 13.94)).toBe(2);
    expect(bandIndex('female', 32)).toBe(5);
    expect(bandIndex('female', 9.9)).toBe(0);
  });

  it('only uses hips for women', () => {
    expect(calculate({ ...imperialMale, hipIn: 79 }).summary?.text).toBe(
      'About 17.5% body fat: Fitness.',
    );
  });

  it('refuses measurements the formula cannot use', () => {
    expect(() => calculate({ ...base, waistCm: 44, neckCm: 45 })).toThrow(
      'The waist must measure more than the neck',
    );
    expect(() => calculate({ ...base, heightCm: Number.NaN })).toThrow('Enter every measurement.');
    expect(() => calculate({ ...base, heightCm: 300 })).toThrow('Height must be between');
    expect(() => calculate({ ...base, neckCm: 5 })).toThrow('Neck must be between');
    expect(() => calculate({ ...base, waistCm: 250 })).toThrow('Waist must be between');
    expect(() => calculate({ ...base, sex: 'female', hipCm: 10 })).toThrow('Hips must be between');
    expect(() => calculate({ ...base, weightKg: 10 })).toThrow('Weight must be 0');
    expect(() => calculate({ ...base, neckCm: 40, waistCm: 42 })).toThrow(
      /outside what the formula can estimate/,
    );
  });

  it('accepts the limits of the imperial form', () => {
    expect(() =>
      measurements({ ...imperialMale, neckIn: 27.5, waistIn: 79, weightLb: 660 }),
    ).not.toThrow();
    expect(() => measurements({ ...imperialMale, heightFt: 7, heightIn: 6.5 })).not.toThrow();
  });
});
