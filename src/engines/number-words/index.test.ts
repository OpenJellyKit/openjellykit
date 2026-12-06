import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import {
  MAX_WHOLE_DIGITS,
  digitsToWords,
  numberToWords,
  parseNumber,
  toOrdinal,
  wholeToWords,
} from './index';

describe('wholeToWords', () => {
  it.each([
    [0n, 'zero'],
    [7n, 'seven'],
    [13n, 'thirteen'],
    [20n, 'twenty'],
    [21n, 'twenty-one'],
    [99n, 'ninety-nine'],
    [100n, 'one hundred'],
    [101n, 'one hundred one'],
    [999n, 'nine hundred ninety-nine'],
    [1000n, 'one thousand'],
    [1005n, 'one thousand five'],
    [1_000_000n, 'one million'],
    [1_234_567n, 'one million two hundred thirty-four thousand five hundred sixty-seven'],
    [2_000_000_001n, 'two billion one'],
    [
      9_007_199_254_740_993n,
      'nine quadrillion seven trillion one hundred ninety-nine billion two hundred fifty-four million seven hundred forty thousand nine hundred ninety-three',
    ],
  ])('%s is %s', (value, words) => {
    expect(wholeToWords(value)).toBe(words);
  });

  it('uses British "and" when asked', () => {
    expect(wholeToWords(105n, { and: true })).toBe('one hundred and five');
    expect(wholeToWords(1005n, { and: true })).toBe('one thousand and five');
    expect(wholeToWords(2100n, { and: true })).toBe('two thousand one hundred');
    expect(wholeToWords(1_000_050n, { and: true })).toBe('one million and fifty');
    expect(wholeToWords(342_115n, { and: true })).toBe(
      'three hundred and forty-two thousand one hundred and fifteen',
    );
    expect(wholeToWords(50n, { and: true })).toBe('fifty');
  });

  it('reaches the decillions and stops there', () => {
    const largest = 10n ** BigInt(MAX_WHOLE_DIGITS) - 1n;
    expect(wholeToWords(largest).startsWith('nine hundred ninety-nine decillion')).toBe(true);
    expect(wholeToWords(10n ** 33n)).toBe('one decillion');
    expect(() => wholeToWords(10n ** BigInt(MAX_WHOLE_DIGITS))).toThrow(
      'That number is too large to spell out.',
    );
  });

  it('ignores the sign', () => {
    expect(wholeToWords(-42n)).toBe('forty-two');
  });
});

describe('toOrdinal', () => {
  it.each([
    ['zero', 'zeroth'],
    ['one', 'first'],
    ['two', 'second'],
    ['three', 'third'],
    ['four', 'fourth'],
    ['five', 'fifth'],
    ['eight', 'eighth'],
    ['nine', 'ninth'],
    ['eleven', 'eleventh'],
    ['twelve', 'twelfth'],
    ['twenty', 'twentieth'],
    ['twenty-one', 'twenty-first'],
    ['one hundred', 'one hundredth'],
    ['one million', 'one millionth'],
    ['ninety-nine', 'ninety-ninth'],
  ])('%s becomes %s', (cardinal, ordinal) => {
    expect(toOrdinal(cardinal)).toBe(ordinal);
  });
});

describe('parseNumber', () => {
  it('reads signs, grouping and decimals', () => {
    expect(parseNumber(' -1,250.75 ')).toEqual({ negative: true, whole: 1250n, fraction: '75' });
    expect(parseNumber('+1 000 000')).toEqual({ negative: false, whole: 1_000_000n, fraction: '' });
    expect(parseNumber('1_000')).toEqual({ negative: false, whole: 1000n, fraction: '' });
    expect(parseNumber('−12')).toEqual({ negative: true, whole: 12n, fraction: '' });
    expect(parseNumber('.5')).toEqual({ negative: false, whole: 0n, fraction: '5' });
    expect(parseNumber('5.')).toEqual({ negative: false, whole: 5n, fraction: '' });
    expect(parseNumber('000042')).toEqual({ negative: false, whole: 42n, fraction: '' });
  });

  it('refuses what is not a number, with a message', () => {
    expect(() => parseNumber('')).toThrow('Enter a number to spell out.');
    expect(() => parseNumber('   ')).toThrow('Enter a number to spell out.');
    expect(() => parseNumber('12abc')).toThrow('“12abc” is not a number.');
    expect(() => parseNumber('1e5')).toThrow('“1e5” is not a number.');
    expect(() => parseNumber('.')).toThrow('“.” is not a number.');
    expect(() => parseNumber('--1')).toThrow('is not a number.');
    expect(() => parseNumber('١٢')).toThrow('is not a number.');
    expect(() => parseNumber('🙂')).toThrow('“🙂” is not a number.');
  });

  it('refuses numbers past the limits', () => {
    expect(() => parseNumber('1'.repeat(MAX_WHOLE_DIGITS + 1))).toThrow(
      'That number is too large to spell out.',
    );
    expect(parseNumber(`000${'9'.repeat(MAX_WHOLE_DIGITS)}`).whole).toBe(
      10n ** BigInt(MAX_WHOLE_DIGITS) - 1n,
    );
    expect(() => parseNumber(`0.${'1'.repeat(101)}`)).toThrow(
      'Up to 100 decimal places can be spelled out.',
    );
  });

  it(
    'takes time in proportion to the length of hostile input',
    () => {
      expect(() => parseNumber(`${'1,'.repeat(200_000)}x`)).toThrow('is not a number.');
      const growth = measureGrowth(
        (size) => `${'1,'.repeat(size)}x`,
        (text) => {
          try {
            parseNumber(text);
          } catch {
            // Refusing it is the expected outcome; only the time is measured here.
          }
        },
        { start: 1_000, max: 200_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('digitsToWords', () => {
  it('reads each digit', () => {
    expect(digitsToWords('075')).toBe('zero seven five');
    expect(digitsToWords('')).toBe('');
  });
});

describe('numberToWords', () => {
  it('spells cardinals with decimals and signs', () => {
    expect(numberToWords('42')).toBe('forty-two');
    expect(numberToWords('-1250.75')).toBe('minus one thousand two hundred fifty point seven five');
    expect(numberToWords('3.14159')).toBe('three point one four one five nine');
    expect(numberToWords('0.05')).toBe('zero point zero five');
    expect(numberToWords('1.50')).toBe('one point five zero');
    expect(numberToWords('-0')).toBe('zero');
    expect(numberToWords('-0.5')).toBe('minus zero point five');
  });

  it('applies the British option', () => {
    expect(numberToWords('101.5', { and: true })).toBe('one hundred and one point five');
  });

  it('spells ordinals', () => {
    expect(numberToWords('1', { ordinal: true })).toBe('first');
    expect(numberToWords('23', { ordinal: true })).toBe('twenty-third');
    expect(numberToWords('100', { ordinal: true })).toBe('one hundredth');
    expect(numberToWords('112', { ordinal: true })).toBe('one hundred twelfth');
    expect(numberToWords('101', { ordinal: true, and: true })).toBe('one hundred and first');
    expect(numberToWords('2.0', { ordinal: true })).toBe('second');
    expect(numberToWords('0', { ordinal: true })).toBe('zeroth');
  });

  it('refuses ordinals that do not exist', () => {
    expect(() => numberToWords('2.5', { ordinal: true })).toThrow(
      'Only a whole number has an ordinal form.',
    );
    expect(() => numberToWords('-3', { ordinal: true })).toThrow('An ordinal cannot be negative.');
  });
});

describe('review probes', () => {
  it.each([
    ['0', 'zero'],
    ['100', 'one hundred'],
    ['1000000', 'one million'],
    ['1001001', 'one million one thousand one'],
    ['-0.05', 'minus zero point zero five'],
    ['.5', 'zero point five'],
  ])('spells %s', (input, expected) => {
    expect(numberToWords(input)).toBe(expected);
  });

  it('spells the largest whole number', () => {
    expect(numberToWords('9'.repeat(MAX_WHOLE_DIGITS))).toMatch(
      /^nine hundred ninety-nine decillion .* nine hundred ninety-nine$/,
    );
  });

  it.each([
    ['0', 'zeroth'],
    ['11', 'eleventh'],
    ['12', 'twelfth'],
    ['40', 'fortieth'],
    ['1000000', 'one millionth'],
    ['101', 'one hundred first'],
  ])('ordinal %s', (input, expected) => {
    expect(numberToWords(input, { ordinal: true })).toBe(expected);
  });

  it('uses British and correctly', () => {
    expect(numberToWords('101000', { and: true })).toBe('one hundred and one thousand');
    expect(numberToWords('1005', { and: true })).toBe('one thousand and five');
    expect(numberToWords('101', { and: true, ordinal: true })).toBe('one hundred and first');
  });

  it('refuses hostile input', () => {
    expect(() => numberToWords('1e5')).toThrow();
    expect(() => numberToWords('١٢٣')).toThrow();
    expect(() => numberToWords('--1')).toThrow();
    expect(() => numberToWords('1'.repeat(MAX_WHOLE_DIGITS + 1))).toThrow();
  });
});
