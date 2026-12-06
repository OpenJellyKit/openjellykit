import { describe, expect, it } from 'vitest';
import {
  convert,
  cookingReadout,
  density,
  formatAmount,
  GRAMS_PER_CUP,
  kitchenFraction,
  readAmount,
  UNITS,
} from './logic';
import type { Options } from './options';

const base: Options = {
  amount: '2',
  from: 'cup',
  to: 'g',
  ingredient: 'flour',
  servingsFrom: 4,
  servingsTo: 4,
};

describe('convert', () => {
  it('converts volumes exactly by definition', () => {
    expect(convert(1, 'tbsp', 'tsp', 'water')).toBeCloseTo(3, 12);
    expect(convert(1, 'cup', 'tbsp', 'water')).toBeCloseTo(16, 12);
    expect(convert(1, 'cup', 'flOz', 'water')).toBeCloseTo(8, 12);
    expect(convert(1, 'cup', 'ml', 'water')).toBeCloseTo(236.5882365, 9);
    expect(convert(1, 'l', 'metricCup', 'water')).toBe(4);
  });

  it('converts weights exactly by definition', () => {
    expect(convert(1, 'lb', 'oz', 'water')).toBeCloseTo(16, 12);
    expect(convert(1, 'kg', 'lb', 'water')).toBeCloseTo(2.20462262185, 10);
    expect(convert(1, 'oz', 'g', 'water')).toBeCloseTo(28.349523125, 12);
  });

  it('crosses between volume and weight through the ingredient', () => {
    expect(convert(1, 'cup', 'g', 'flour')).toBeCloseTo(125, 9);
    expect(convert(2, 'cup', 'g', 'sugar')).toBeCloseTo(400, 9);
    expect(convert(1, 'cup', 'g', 'butter')).toBeCloseTo(227, 9);
    expect(convert(1, 'ml', 'g', 'water')).toBeCloseTo(1, 3);
    expect(convert(125, 'g', 'cup', 'flour')).toBeCloseTo(1, 12);
    expect(convert(1, 'tbsp', 'g', 'butter')).toBeCloseTo(227 / 16, 9);
  });

  it('round-trips every pair of units for every ingredient', () => {
    for (const ingredient of Object.keys(GRAMS_PER_CUP) as Options['ingredient'][]) {
      for (const from of UNITS) {
        for (const to of UNITS) {
          const there = convert(3.7, from, to, ingredient);
          expect(convert(there, to, from, ingredient)).toBeCloseTo(3.7, 9);
        }
      }
      expect(density(ingredient)).toBeGreaterThan(0.2);
      expect(density(ingredient)).toBeLessThan(1.5);
    }
  });
});

describe('readAmount', () => {
  it('reads decimals, fractions and mixed numbers', () => {
    expect(readAmount('2')).toBe(2);
    expect(readAmount('0.75')).toBe(0.75);
    expect(readAmount('3/4')).toBe(0.75);
    expect(readAmount('1 1/2')).toBe(1.5);
    expect(readAmount(' 1⁄3 ')).toBeCloseTo(1 / 3, 15);
  });

  it('refuses what is not an amount', () => {
    expect(() => readAmount('')).toThrow('Enter an amount to convert.');
    expect(() => readAmount('  ')).toThrow('Enter an amount to convert.');
    expect(() => readAmount('0')).toThrow('The amount must be greater than zero.');
    expect(() => readAmount('-1')).toThrow('The amount must be greater than zero.');
    expect(() => readAmount('two cups')).toThrow('is not a number');
    expect(() => readAmount('1/0')).toThrow('zero as its denominator');
    expect(() => readAmount('2e6')).toThrow('Keep the amount under one million.');
  });
});

describe('kitchenFraction', () => {
  it('finds the nearest measure', () => {
    expect(kitchenFraction(0.5)).toBe('½');
    expect(kitchenFraction(0.33)).toBe('⅓');
    expect(kitchenFraction(0.66)).toBe('⅔');
    expect(kitchenFraction(1.5)).toBe('1 ½');
    expect(kitchenFraction(2.97)).toBe('3');
    expect(kitchenFraction(1.13)).toBe('1 ⅛');
    expect(kitchenFraction(4)).toBe('4');
  });

  it('gives nothing for amounts too small or too large to measure that way', () => {
    expect(kitchenFraction(0.01)).toBeUndefined();
    expect(kitchenFraction(500)).toBeUndefined();
    expect(kitchenFraction(Number.NaN)).toBeUndefined();
  });
});

describe('formatAmount', () => {
  it('uses fewer decimals for larger amounts', () => {
    expect(formatAmount(0.0423)).toBe('0.042');
    expect(formatAmount(2.345)).toBe('2.35');
    expect(formatAmount(12.345)).toBe('12.3');
    expect(formatAmount(1234.5)).toBe('1,235');
  });
});

describe('cookingReadout', () => {
  it('converts two cups of flour to grams', () => {
    const readout = cookingReadout(base);
    expect(readout.summary?.text).toBe('2 cups = 250 g (Flour, all-purpose)');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('250 g');
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note', tone: 'info' });
  });

  it('scales by servings before converting', () => {
    const readout = cookingReadout({ ...base, amount: '1 1/2', servingsFrom: 4, servingsTo: 6 });
    expect(readout.summary?.text).toBe('2.25 cups = 281 g (Flour, all-purpose)');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '× 1.5',
      '2.25 cups',
      '125 g per US cup (0.528 g/ml)',
    ]);
  });

  it('shows kitchen measures when converting into spoons or cups', () => {
    const readout = cookingReadout({
      ...base,
      amount: '100',
      from: 'g',
      to: 'cup',
      ingredient: 'sugar',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '0.5 cups',
      '½ cup',
    ]);
  });

  it('names a kitchen measure that rounds to exactly one in the singular', () => {
    const stats = (amount: string) => {
      const section = cookingReadout({ ...base, amount, from: 'g', to: 'cup', ingredient: 'flour' })
        .sections[0];
      return section?.kind === 'stats' ? section.stats.map((stat) => stat.value) : [];
    };
    expect(stats('130')).toEqual(['1.04 cups', '1 cup']);
    expect(stats('120')).toEqual(['0.96 cups', '1 cup']);
    expect(stats('250')).toEqual(['2 cups', '2 cups']);
  });

  it('needs no ingredient for volume to volume, and says so', () => {
    const readout = cookingReadout({ ...base, amount: '1', from: 'tbsp', to: 'tsp' });
    expect(readout.summary?.text).toBe('1 tbsp = 3 tsp');
    expect(readout.sections.some((section) => section.kind === 'rows')).toBe(false);
    expect(readout.sections.at(-1)).toMatchObject({ text: expect.stringContaining('exact') });
  });

  it('lists every other unit in the table', () => {
    const readout = cookingReadout(base);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(UNITS.length - 1);
    expect(
      table?.kind === 'table' && table.rows.find((row) => row[0] === 'tablespoons (US)'),
    ).toEqual(['tablespoons (US)', '32', '32']);
  });

  it('refuses servings out of range', () => {
    expect(() => cookingReadout({ ...base, servingsFrom: 0 })).toThrow('Servings must be');
    expect(() => cookingReadout({ ...base, servingsTo: Number.NaN })).toThrow('Servings must be');
  });
});
