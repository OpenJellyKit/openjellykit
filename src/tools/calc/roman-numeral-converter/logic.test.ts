import { describe, expect, it } from 'vitest';
import { calculate, fromRoman, normalizeNumeral, toRoman } from './logic';

describe('toRoman', () => {
  it.each([
    [1, 'I'],
    [4, 'IV'],
    [9, 'IX'],
    [14, 'XIV'],
    [40, 'XL'],
    [90, 'XC'],
    [400, 'CD'],
    [900, 'CM'],
    [1994, 'MCMXCIV'],
    [2026, 'MMXXVI'],
    [3888, 'MMMDCCCLXXXVIII'],
    [3999, 'MMMCMXCIX'],
  ])('%i is %s', (value, numeral) => {
    expect(toRoman(value)).toBe(numeral);
  });

  it('refuses values without a standard numeral', () => {
    expect(() => toRoman(0)).toThrow('There is no Roman numeral for zero.');
    expect(() => toRoman(4000)).toThrow('Standard Roman numerals stop at 3999 (MMMCMXCIX).');
    expect(() => toRoman(-1)).toThrow('Only whole numbers from 1 to 3999 have Roman numerals.');
    expect(() => toRoman(2.5)).toThrow('Only whole numbers from 1 to 3999 have Roman numerals.');
    expect(() => toRoman(Number.NaN)).toThrow('Only whole numbers');
  });

  it('round-trips every value from 1 to 3999', () => {
    for (let value = 1; value <= 3999; value += 1) {
      const parsed = fromRoman(toRoman(value));
      expect(parsed.value).toBe(value);
      expect(parsed.standard).toBe(true);
    }
  });
});

describe('fromRoman', () => {
  it('reads numerals in either case, with spaces', () => {
    expect(fromRoman('mcmxciv').value).toBe(1994);
    expect(fromRoman(' MM XX VI ').value).toBe(2026);
  });

  it('reads the Unicode numeral characters', () => {
    expect(normalizeNumeral('Ⅻ')).toBe('XII');
    expect(fromRoman('ⅯⅯⅩⅩⅥ').value).toBe(2026);
    expect(fromRoman('ⅹⅰⅰ').value).toBe(12);
  });

  it('reads non-standard numerals and flags them', () => {
    expect(fromRoman('IIII')).toEqual({ value: 4, numeral: 'IIII', standard: false });
    expect(fromRoman('IM')).toEqual({ value: 999, numeral: 'IM', standard: false });
    expect(fromRoman('VV').standard).toBe(false);
    expect(fromRoman('MMMCMXCVIIII')).toEqual({
      value: 3999,
      numeral: 'MMMCMXCVIIII',
      standard: false,
    });
  });

  it('refuses what is not a numeral', () => {
    expect(() => fromRoman('')).toThrow('Enter a number from 1 to 3999, or a Roman numeral.');
    expect(() => fromRoman('MXQ')).toThrow('“Q” is not a Roman numeral letter.');
    expect(() => fromRoman('X🙂')).toThrow('“🙂” is not a Roman numeral letter.');
    expect(() => fromRoman('MMMMM')).toThrow(
      'That numeral adds up to more than 3999, the largest standard value.',
    );
    expect(() => fromRoman('I'.repeat(21))).toThrow(
      'That numeral is too long to be a standard Roman numeral.',
    );
  });
});

describe('calculate', () => {
  it('turns a number into a numeral with its parts', () => {
    const readout = calculate({ input: '1994' });
    const [stats, table] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('MCMXCIV');
    expect(table?.kind === 'table' && table.title).toBe('1000 + 900 + 90 + 4 = 1994');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['M', '1000'],
      ['CM', '900'],
      ['XC', '90'],
      ['IV', '4'],
    ]);
  });

  it('accepts a grouped number', () => {
    const stats = calculate({ input: '3,999' }).sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('MMMCMXCIX');
  });

  it('turns a numeral into a number and warns about a non-standard one', () => {
    const plain = calculate({ input: 'xiv' });
    expect(plain.sections.map((section) => section.kind)).toEqual(['stats', 'table']);
    const odd = calculate({ input: 'IIII' });
    expect(odd.sections[1]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: '“IIII” is not written the standard way. Its value is read by the usual rule, and the standard form is IV.',
    });
  });

  it('reports bad input', () => {
    expect(() => calculate({ input: '  ' })).toThrow('Enter a number from 1 to 3999');
    expect(() => calculate({ input: '0' })).toThrow('There is no Roman numeral for zero.');
    expect(() => calculate({ input: '1.5' })).toThrow('Only whole numbers');
    expect(() => calculate({ input: '-3' })).toThrow('Only whole numbers');
    expect(() => calculate({ input: '12345' })).toThrow('Standard Roman numerals stop at 3999');
    expect(() => calculate({ input: ',' })).toThrow('“,” is not a Roman numeral letter.');
  });
});

describe('review probes', () => {
  it('handles boundaries', () => {
    expect(toRoman(3999)).toBe('MMMCMXCIX');
    expect(fromRoman('mmmcmxcix').value).toBe(3999);
    expect(fromRoman('Ⅻ').value).toBe(12);
    expect(fromRoman('ⅿⅽⅾ').value).toBe(1400);
    expect(() => fromRoman('MMMM')).toThrow();
    expect(() => toRoman(4000)).toThrow();
    expect(() => toRoman(0)).toThrow();
    expect(() => fromRoman('ABC')).toThrow();
    expect(() => calculate({ input: '2.5' })).toThrow();
    expect(() => calculate({ input: '-3' })).toThrow();
  });
});
