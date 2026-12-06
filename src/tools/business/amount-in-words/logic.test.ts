import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  amountInWords,
  applyCase,
  calculate,
  groupDigits,
  indianWords,
  parseAmount,
} from './logic';
import type { Options } from './options';

const base: Options = {
  amount: '1,250.75',
  currency: 'USD',
  numbering: 'western',
  style: 'words',
  letterCase: 'sentence',
  only: false,
  and: false,
};

const words = (patch: Partial<Options>) => amountInWords({ ...base, ...patch }).words;

describe('amountInWords', () => {
  it('writes dollars and cents', () => {
    expect(amountInWords(base)).toEqual({
      words: 'One thousand two hundred fifty dollars and seventy-five cents',
      figures: 'USD 1,250.75',
    });
  });

  it('uses the singular for one unit', () => {
    expect(words({ amount: '1.01' })).toBe('One dollar and one cent');
    expect(words({ amount: '0.01', currency: 'GBP' })).toBe('Zero pounds and one penny');
    expect(words({ amount: '2.02', currency: 'GBP' })).toBe('Two pounds and two pence');
  });

  it('leaves out the smaller unit when it is zero, and writes zero itself', () => {
    expect(words({ amount: '500' })).toBe('Five hundred dollars');
    expect(words({ amount: '0' })).toBe('Zero dollars');
    expect(words({ amount: '.5', currency: 'EUR' })).toBe('Zero euros and fifty cents');
  });

  it('writes the cheque fraction style, always with the plural', () => {
    expect(words({ style: 'fraction' })).toBe('One thousand two hundred fifty and 75/100 dollars');
    expect(words({ amount: '1', style: 'fraction' })).toBe('One and 00/100 dollars');
  });

  it('writes Indian numbering with lakh and crore', () => {
    expect(
      amountInWords({
        ...base,
        amount: '12345678.50',
        currency: 'INR',
        numbering: 'indian',
        letterCase: 'title',
        only: true,
      }),
    ).toEqual({
      words:
        'One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight Rupees And Fifty Paise Only',
      figures: 'INR 1,23,45,678.50',
    });
  });

  it('handles currencies without a smaller unit', () => {
    expect(words({ amount: '1000', currency: 'JPY' })).toBe('One thousand yen');
    expect(words({ amount: '1000.00', currency: 'JPY', style: 'fraction' })).toBe(
      'One thousand yen',
    );
    expect(amountInWords({ ...base, amount: '1000', currency: 'JPY' }).figures).toBe('JPY 1,000');
  });

  it('applies British "and" and every letter case', () => {
    expect(words({ amount: '105', and: true, currency: 'GBP' })).toBe(
      'One hundred and five pounds',
    );
    expect(words({ amount: '2', letterCase: 'upper' })).toBe('TWO DOLLARS');
    expect(words({ amount: '2', letterCase: 'lower', only: true })).toBe('two dollars only');
  });

  it('reaches fifteen digits exactly', () => {
    expect(words({ amount: '999999999999999' })).toBe(
      'Nine hundred ninety-nine trillion nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine dollars',
    );
  });
});

describe('indianWords', () => {
  it.each([
    [0n, 'zero'],
    [99n, 'ninety-nine'],
    [1000n, 'one thousand'],
    [100000n, 'one lakh'],
    [1050000n, 'ten lakh fifty thousand'],
    [10000000n, 'one crore'],
    [1000000000n, 'one hundred crore'],
    [100000000000000n, 'one crore crore'],
    [
      123456789012345n,
      'one crore twenty-three lakh forty-five thousand six hundred seventy-eight crore ninety lakh twelve thousand three hundred forty-five',
    ],
  ])('%s is %s', (value, expected) => {
    expect(indianWords(value)).toBe(expected);
  });

  it('puts British "and" before a final part under a hundred', () => {
    expect(indianWords(100005n, true)).toBe('one lakh and five');
    expect(indianWords(105n, true)).toBe('one hundred and five');
  });
});

describe('groupDigits', () => {
  it.each([
    ['1', 'western', '1'],
    ['1234', 'western', '1,234'],
    ['1234567', 'western', '1,234,567'],
    ['123', 'indian', '123'],
    ['1234', 'indian', '1,234'],
    ['1234567', 'indian', '12,34,567'],
    ['123456789', 'indian', '12,34,56,789'],
  ] as const)('%s (%s) is %s', (digits, numbering, expected) => {
    expect(groupDigits(digits, numbering)).toBe(expected);
  });
});

describe('parseAmount', () => {
  it('ignores grouping, spaces and a leading currency sign or code', () => {
    expect(parseAmount('$1,250.75', 'USD', 2)).toEqual({ whole: 1250n, minor: 75n });
    expect(parseAmount('USD 1 250', 'USD', 2)).toEqual({ whole: 1250n, minor: 0n });
    expect(parseAmount('₹12,34,567.5', 'INR', 2)).toEqual({ whole: 1234567n, minor: 50n });
    expect(parseAmount('1 000', 'EUR', 2)).toEqual({ whole: 1000n, minor: 0n });
  });

  it('accepts trailing zeros past the currency precision, and minus zero', () => {
    expect(parseAmount('1.990', 'USD', 2)).toEqual({ whole: 1n, minor: 99n });
    expect(parseAmount('-0.00', 'USD', 2)).toEqual({ whole: 0n, minor: 0n });
  });

  it('refuses what it cannot read exactly, with the reason', () => {
    expect(() => parseAmount('', 'USD', 2)).toThrow('Enter an amount.');
    expect(() => parseAmount('   ', 'USD', 2)).toThrow('Enter an amount.');
    expect(() => parseAmount('twelve', 'USD', 2)).toThrow('“twelve” is not an amount.');
    expect(() => parseAmount('1.2.3', 'USD', 2)).toThrow('is not an amount');
    expect(() => parseAmount('-5', 'USD', 2)).toThrow('Enter an amount of zero or more.');
    expect(() => parseAmount('−5', 'USD', 2)).toThrow('Enter an amount of zero or more.');
    expect(() => parseAmount('1.999', 'USD', 2)).toThrow(
      'USD amounts have at most 2 decimal places.',
    );
    expect(() => parseAmount('10.5', 'JPY', 0)).toThrow('JPY amounts have no decimal places.');
    expect(() => parseAmount('1'.repeat(16), 'USD', 2)).toThrow(
      'Amounts can have up to 15 digits before the decimal point.',
    );
  });

  it('refuses a comma that is not digit grouping, so a decimal comma is never read as thousands', () => {
    expect(() => parseAmount('12,50', 'EUR', 2)).toThrow('is not an amount');
    expect(() => parseAmount('1.000,00', 'EUR', 2)).toThrow('is not an amount');
    expect(() => parseAmount('1,2,3', 'USD', 2)).toThrow('is not an amount');
    expect(() => parseAmount('1,0000', 'USD', 2)).toThrow('is not an amount');
    expect(parseAmount('1,234,567.89', 'USD', 2)).toEqual({ whole: 1234567n, minor: 89n });
    expect(parseAmount('1,00,000', 'INR', 2)).toEqual({ whole: 100000n, minor: 0n });
  });

  it('counts leading zeros out of the digit limit', () => {
    expect(parseAmount(`0000${'9'.repeat(15)}`, 'USD', 2).whole).toBe(999999999999999n);
  });

  it('gives a detail line for unreadable input', () => {
    try {
      parseAmount('12a', 'USD', 2);
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).detail).toContain('1,250.75');
    }
  });
});

describe('applyCase', () => {
  it('capitalises each word and each hyphenated part in title case, accents included', () => {
    expect(applyCase('twenty-five élan only', 'title')).toBe('Twenty-Five Élan Only');
    expect(applyCase('', 'sentence')).toBe('');
  });
});

describe('calculate', () => {
  it('returns the words and figures as copyable rows', () => {
    const readout = calculate(base);
    expect(readout.summary?.text).toBe(
      'One thousand two hundred fifty dollars and seventy-five cents',
    );
    const section = readout.sections[0];
    expect(section?.kind).toBe('rows');
    if (section?.kind === 'rows') {
      expect(section.rows.map((row) => row.value)).toEqual([
        'One thousand two hundred fifty dollars and seventy-five cents',
        'USD 1,250.75',
      ]);
    }
  });
});
