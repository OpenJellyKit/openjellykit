import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  comparePacks,
  formatUnitPrice,
  packsFromOptions,
  unitPriceReadout,
  type Pack,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const pack = (name: string, price: number, size: number, unit: Pack['unit']): Pack => ({
  name,
  price,
  size,
  unit,
});

describe('comparePacks', () => {
  it('finds the cheapest per kilogram among the default packs', () => {
    const result = comparePacks(packsFromOptions(defaultValues(fields)), 'auto');
    expect(result.per).toBe('kg');
    expect(result.best).toEqual(['B']);
    expect(result.packs.map((p) => p.name)).toEqual(['A', 'B', 'C']);
    expect(result.packs[0]?.unitPrice).toBeCloseTo(6.98, 10);
    expect(result.packs[1]?.unitPrice).toBeCloseTo(5.99, 10);
    expect(result.packs[2]?.unitPrice).toBeCloseTo(6.45, 10);
    expect(result.packs[0]?.overBest).toBeCloseTo(((6.98 - 5.99) / 5.99) * 100, 10);
  });

  it('treats 16 oz and 1 lb at the same price as a tie despite rounding', () => {
    const result = comparePacks([pack('A', 4, 16, 'oz'), pack('B', 4, 1, 'lb')], 'lb');
    expect(result.best).toEqual(['A', 'B']);
    expect(result.packs[0]?.unitPrice).toBeCloseTo(4, 12);
    expect(result.packs.every((p) => p.overBest === 0)).toBe(true);
  });

  it('compares a multipack of cans with a bottle per litre', () => {
    const result = comparePacks([pack('A', 4.5, 1980, 'ml'), pack('B', 3, 2, 'l')], 'auto');
    expect(result.per).toBe('l');
    expect(result.packs[0]?.unitPrice).toBeCloseTo(4.5 / 1.98, 10);
    expect(result.best).toEqual(['B']);
  });

  it('converts US fluid ounces and prices per 100 ml', () => {
    const result = comparePacks([pack('A', 1, 12, 'floz')], '100ml');
    expect(result.packs[0]?.unitPrice).toBeCloseTo(100 / (12 * 29.5735295625), 12);
  });

  it('prices by the item', () => {
    const result = comparePacks([pack('A', 3.6, 12, 'item'), pack('B', 1.75, 6, 'item')], 'auto');
    expect(result.per).toBe('item');
    expect(result.packs[0]?.unitPrice).toBeCloseTo(0.3, 12);
    expect(result.best).toEqual(['B']);
  });

  it('skips packs left at zero or cleared', () => {
    const result = comparePacks(
      [
        pack('A', 2, 100, 'g'),
        pack('B', 0, 0, 'kg'),
        pack('C', Number.NaN, 5, 'item'),
        pack('D', 1, 0, 'ml'),
      ],
      'auto',
    );
    expect(result.packs.map((p) => p.name)).toEqual(['A']);
  });

  it('handles very large and very small sizes', () => {
    const result = comparePacks(
      [pack('A', 1_000_000, 1_000_000_000, 'kg'), pack('B', 0.01, 0.001, 'g')],
      '100g',
    );
    expect(result.packs[0]?.unitPrice).toBeCloseTo(1e-4, 15);
    expect(result.packs[1]?.unitPrice).toBeCloseTo(1000, 9);
    expect(result.best).toEqual(['A']);
  });

  it('refuses what cannot be compared', () => {
    const cases: [Pack[], string, Parameters<typeof comparePacks>[1]][] = [
      [[], s.noPacks, 'auto'],
      [[pack('A', 0, 0, 'g')], s.noPacks, 'auto'],
      [[pack('A', -1, 5, 'g')], s.negative('A'), 'auto'],
      [[pack('A', 1, -5, 'g')], s.negative('A'), 'auto'],
      [[pack('A', 1, 5, 'g'), pack('B', 1, 5, 'ml')], s.mixed('A', 'B'), 'auto'],
      [[pack('A', 1, 5, 'g')], s.wrongPer, 'l'],
    ];
    for (const [packs, message, per] of cases) {
      expect(() => comparePacks(packs, per)).toThrow(ToolError);
      expect(() => comparePacks(packs, per)).toThrow(message);
    }
  });
});

describe('unitPriceReadout', () => {
  it('names the best pack and the saving against the dearest', () => {
    const readout = unitPriceReadout(packsFromOptions(defaultValues(fields)), 'auto');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.bestIs('B') });
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['A', '3.49', '500 g', '6.980', '16.5% more'],
      ['B', '5.99', '1 kg', '5.990', 'Best'],
      ['C', '1.29', '200 g', '6.450', '7.7% more'],
    ]);
    const note = readout.sections[2];
    expect(note?.kind === 'note' && note.text).toBe(s.saving('B', '14.2', 'A'));
  });

  it('reports ties and a single pack honestly', () => {
    const tie = unitPriceReadout(
      [pack('A', 2, 1, 'kg'), pack('B', 1, 500, 'g'), pack('C', 4, 2, 'kg')],
      'kg',
    );
    expect(tie.summary?.text).toBe(s.tiedBest('A, B and C'));
    expect(tie.sections).toHaveLength(2);
    const one = unitPriceReadout([pack('Ä', 2, 1, 'kg')], 'auto');
    expect(one.summary).toEqual({ tone: 'neutral', text: s.onlyOne('Ä') });
  });
});

describe('formatUnitPrice', () => {
  it('keeps enough decimals to separate close prices', () => {
    expect(formatUnitPrice(1234.567)).toBe('1,234.57');
    expect(formatUnitPrice(6.98)).toBe('6.980');
    expect(formatUnitPrice(0.3)).toBe('0.3000');
    expect(formatUnitPrice(0)).toBe('0.0000');
  });
});
