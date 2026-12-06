import { describe, expect, it } from 'vitest';
import { parseRational, rational } from '@/engines/rational';
import {
  decimalExponent,
  roundNumber,
  roundingReadout,
  roundToInteger,
  RULES,
  terminatingPlaces,
  toFixedExact,
} from './logic';
import type { Options, Rule } from './options';

const base: Options = {
  number: '2.675',
  target: 'places',
  places: 2,
  multiple: '0.05',
  significant: 3,
  rule: 'halfUp',
};

const round = (number: string, extra: Partial<Options> = {}) =>
  roundNumber({ ...base, number, ...extra }).text;

const integer = (text: string, rule: Rule) => roundToInteger(parseRational(text), rule);

describe('roundToInteger', () => {
  // The table published for Java's RoundingMode, checked by hand.
  const table: Record<string, Partial<Record<Rule, bigint>>> = {
    '5.5': { up: 6n, down: 5n, ceiling: 6n, floor: 5n, halfUp: 6n, halfDown: 5n, halfEven: 6n },
    '2.5': { up: 3n, down: 2n, ceiling: 3n, floor: 2n, halfUp: 3n, halfDown: 2n, halfEven: 2n },
    '1.6': { up: 2n, down: 1n, ceiling: 2n, floor: 1n, halfUp: 2n, halfDown: 2n, halfEven: 2n },
    '1.1': { up: 2n, down: 1n, ceiling: 2n, floor: 1n, halfUp: 1n, halfDown: 1n, halfEven: 1n },
    '1.0': { up: 1n, down: 1n, ceiling: 1n, floor: 1n, halfUp: 1n, halfDown: 1n, halfEven: 1n },
    '-1.0': { up: -1n, down: -1n, ceiling: -1n, floor: -1n, halfUp: -1n, halfEven: -1n },
    '-1.1': { up: -2n, down: -1n, ceiling: -1n, floor: -2n, halfUp: -1n, halfEven: -1n },
    '-1.6': { up: -2n, down: -1n, ceiling: -1n, floor: -2n, halfUp: -2n, halfEven: -2n },
    '-2.5': {
      up: -3n,
      down: -2n,
      ceiling: -2n,
      floor: -3n,
      halfUp: -3n,
      halfDown: -2n,
      halfEven: -2n,
    },
    '-5.5': {
      up: -6n,
      down: -5n,
      ceiling: -5n,
      floor: -6n,
      halfUp: -6n,
      halfDown: -5n,
      halfEven: -6n,
    },
  };
  for (const [input, expected] of Object.entries(table)) {
    it(`rounds ${input} like the reference table`, () => {
      for (const [rule, value] of Object.entries(expected)) {
        expect(integer(input, rule as Rule)).toBe(value);
      }
    });
  }

  it('handles the half rules that lean one way, and half to odd', () => {
    expect(integer('2.5', 'halfCeiling')).toBe(3n);
    expect(integer('-2.5', 'halfCeiling')).toBe(-2n);
    expect(integer('2.5', 'halfFloor')).toBe(2n);
    expect(integer('-2.5', 'halfFloor')).toBe(-3n);
    expect(integer('2.5', 'halfOdd')).toBe(3n);
    expect(integer('3.5', 'halfOdd')).toBe(3n);
    expect(integer('-3.5', 'halfOdd')).toBe(-3n);
    expect(integer('3.5', 'halfEven')).toBe(4n);
  });

  it('only treats exact halves as ties', () => {
    expect(integer('2.5000000000000000000001', 'halfDown')).toBe(3n);
    expect(integer('2.4999999999999999999999', 'halfUp')).toBe(2n);
  });
});

describe('roundNumber', () => {
  it('rounds the number as written, not its binary value', () => {
    // 2.675 is stored as 2.67499999… in binary; written down, it is a tie.
    expect(round('2.675')).toBe('2.68');
    expect(round('1.005')).toBe('1.01');
    expect(round('2.675', { rule: 'halfEven' })).toBe('2.68');
    expect(round('2.665', { rule: 'halfEven' })).toBe('2.66');
  });

  it('keeps trailing zeros the precision implies', () => {
    expect(round('2.5', { places: 3 })).toBe('2.500');
    expect(round('7', { places: 2 })).toBe('7.00');
    expect(round('0', { places: 1 })).toBe('0.0');
  });

  it('rounds to tens and hundreds with negative places', () => {
    expect(round('1234.5', { places: -1 })).toBe('1230');
    expect(round('1250', { places: -2 })).toBe('1300');
    expect(round('1250', { places: -2, rule: 'halfEven' })).toBe('1200');
    expect(round('-1250', { places: -2 })).toBe('-1300');
  });

  it('rounds to the nearest multiple', () => {
    const multiple = (number: string, step: string, rule: Rule = 'halfUp') =>
      round(number, { target: 'multiple', multiple: step, rule });
    expect(multiple('2.67', '0.05')).toBe('2.65');
    expect(multiple('2.675', '0.05')).toBe('2.70');
    expect(multiple('17', '5')).toBe('15');
    expect(multiple('17.5', '5')).toBe('20');
    expect(multiple('17', '5', 'ceiling')).toBe('20');
    expect(multiple('1.3', '0.25')).toBe('1.25');
    expect(multiple('-1.3', '0.25', 'floor')).toBe('-1.50');
  });

  it('rounds to a multiple that never ends in decimal, exactly', () => {
    const result = roundNumber({ ...base, number: '0.5', target: 'multiple', multiple: '1/3' });
    expect(result.value).toEqual(rational(2n, 3n));
    expect(result.text).toBe('0.66666666666666666667');
  });

  it('rounds to significant figures', () => {
    const sig = (number: string, significant: number, rule: Rule = 'halfUp') =>
      round(number, { target: 'significant', significant, rule });
    expect(sig('123456', 3)).toBe('123000');
    expect(sig('0.00123456', 3)).toBe('0.00123');
    expect(sig('3.14159', 1)).toBe('3');
    expect(sig('2.4999', 3)).toBe('2.50');
    expect(sig('9.996', 3)).toBe('10.0');
    expect(sig('-0.0004567', 2, 'down')).toBe('-0.00045');
    expect(sig('0', 3)).toBe('0.00');
    expect(sig('1e-30', 2)).toBe('0.0000000000000000000000000000010');
  });

  it('reads fractions, exponents, Unicode minus and huge numbers', () => {
    expect(round('2/3')).toBe('0.67');
    expect(round('1.5e3', { places: -3 })).toBe('2000');
    expect(round('−2.5', { places: 0 })).toBe('-3');
    const huge = `${'9'.repeat(150)}.5`;
    expect(round(huge, { places: 0 })).toBe(`1${'0'.repeat(150)}`);
  });

  it('refuses what it cannot round, with a message', () => {
    expect(() => round('')).toThrow('Enter a number to round.');
    expect(() => round('   ')).toThrow('Enter a number to round.');
    expect(() => round('abc')).toThrow('is not a number');
    expect(() => round('Infinity')).toThrow('is not a number');
    expect(() => round('1', { target: 'multiple', multiple: '0' })).toThrow(
      'The multiple must be greater than zero.',
    );
    expect(() => round('1', { target: 'multiple', multiple: '-2' })).toThrow(
      'The multiple must be greater than zero.',
    );
    expect(() => round('1', { target: 'multiple', multiple: '' })).toThrow(
      'Enter the multiple to round to.',
    );
    expect(() => round('1', { places: 1.5 })).toThrow('Decimal places must be a whole number');
    expect(() => round('1', { places: Number.NaN })).toThrow('Decimal places must be');
    expect(() => round('1', { target: 'significant', significant: 0 })).toThrow(
      'Significant figures must be a whole number',
    );
    expect(() => round('1e9999')).toThrow('exponent is too large');
  });
});

describe('helpers', () => {
  it('finds the decimal exponent exactly', () => {
    expect(decimalExponent(parseRational('1'))).toBe(0);
    expect(decimalExponent(parseRational('9.999'))).toBe(0);
    expect(decimalExponent(parseRational('10'))).toBe(1);
    expect(decimalExponent(parseRational('0.001'))).toBe(-3);
    expect(decimalExponent(parseRational('0.00099'))).toBe(-4);
    expect(decimalExponent(parseRational('-250'))).toBe(2);
    expect(decimalExponent(parseRational('1/3'))).toBe(-1);
  });

  it('knows which fractions end', () => {
    expect(terminatingPlaces(parseRational('0.125'))).toBe(3);
    expect(terminatingPlaces(parseRational('7'))).toBe(0);
    expect(terminatingPlaces(parseRational('1/3'))).toBeUndefined();
    expect(toFixedExact(parseRational('-0.05'), 2)).toBe('-0.05');
    expect(toFixedExact(parseRational('5/2'), 2)).toBe('2.50');
  });
});

describe('roundingReadout', () => {
  it('shows the result, the change and every rule', () => {
    const readout = roundingReadout({ ...base, number: '2.5', places: 0 });
    expect(readout.summary?.text).toBe('3 (Half up)');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual(['3', '0.5']);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(RULES.length);
    expect(table?.kind === 'table' && table.rows.map((row) => row[1])).toEqual([
      '3',
      '2',
      '2',
      '3',
      '3',
      '2',
      '3',
      '2',
      '3',
      '2',
    ]);
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note' });
  });

  it('marks a change that never ends as approximate and gives the exact fraction', () => {
    const readout = roundingReadout({
      ...base,
      number: '0.5',
      target: 'multiple',
      multiple: '1/3',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[1]?.value.startsWith('≈ 0.1666')).toBe(true);
    expect(JSON.stringify(readout)).toContain('2/3');
  });

  it('says nothing about ties when there is none', () => {
    const readout = roundingReadout(base);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(true);
    const plain = roundingReadout({ ...base, number: '2.674' });
    expect(plain.sections.some((section) => section.kind === 'note')).toBe(false);
  });
});
