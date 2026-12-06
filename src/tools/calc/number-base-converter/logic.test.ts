import { describe, expect, it } from 'vitest';
import { MAX_DIGITS } from './limits';
import { calculate, formatInBase, parseInBase } from './logic';
import type { Inputs } from './options';

const base: Inputs = { number: '255', from: '10', fromBase: 36, alsoShow: 36, uppercase: false };

function rows(inputs: Inputs): Record<string, string> {
  const section = calculate(inputs).sections[1];
  if (section?.kind !== 'rows') throw new Error('no rows');
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
}

describe('parseInBase', () => {
  it('reads known values in common bases', () => {
    expect(parseInBase('11111111', 2)).toBe(255n);
    expect(parseInBase('377', 8)).toBe(255n);
    expect(parseInBase('ff', 16)).toBe(255n);
    expect(parseInBase('FF', 16)).toBe(255n);
    expect(parseInBase('73', 36)).toBe(255n);
    expect(parseInBase('zz', 36)).toBe(1295n);
    expect(parseInBase('12', 3)).toBe(5n);
  });

  it('accepts prefixes, signs and separators', () => {
    expect(parseInBase('0xFF', 16)).toBe(255n);
    expect(parseInBase('0b1010', 2)).toBe(10n);
    expect(parseInBase('0o17', 8)).toBe(15n);
    expect(parseInBase('-ff', 16)).toBe(-255n);
    expect(parseInBase('−10', 10)).toBe(-10n);
    expect(parseInBase('+42', 10)).toBe(42n);
    expect(parseInBase('1111 0000_1010', 2)).toBe(0xf0an);
    expect(parseInBase('-0', 10)).toBe(0n);
  });

  it('handles numbers far beyond 2^53 exactly', () => {
    const big = 2n ** 200n + 12345n;
    expect(parseInBase(big.toString(36), 36)).toBe(big);
    expect(parseInBase(big.toString(7), 7)).toBe(big);
    expect(parseInBase('9007199254740993', 10)).toBe(9007199254740993n);
  });

  it('round-trips through every base', () => {
    const value = 123456789012345678901234567890n;
    for (let b = 2; b <= 36; b += 1) {
      expect(parseInBase(formatInBase(value, b), b)).toBe(value);
      expect(parseInBase(formatInBase(-value, b, true), b)).toBe(-value);
    }
  });

  it('reports bad digits by name', () => {
    expect(() => parseInBase('102', 2)).toThrow('“2” is not a digit in base 2.');
    expect(() => parseInBase('1g', 16)).toThrow('“g” is not a digit in base 16.');
    expect(() => parseInBase('12🙂', 10)).toThrow('“🙂” is not a digit in base 10.');
    expect(() => parseInBase('１２', 10)).toThrow('“１” is not a digit in base 10.');
    expect(() => parseInBase('1.5', 10)).toThrow('“.” is not a digit in base 10.');
    expect(() => parseInBase('0x10', 10)).toThrow('“x” is not a digit in base 10.');
    try {
      parseInBase('z', 20);
    } catch (error) {
      expect((error as { detail?: string }).detail).toBe(
        'Base 20 uses the digits 0 to 9 and the letters a to j, in either case.',
      );
    }
  });

  it('refuses empty input, bad bases and overlong input', () => {
    expect(() => parseInBase('', 10)).toThrow('Enter a number to convert.');
    expect(() => parseInBase('  - ', 10)).toThrow('Enter a number to convert.');
    expect(() => parseInBase('0x', 16)).toThrow('Enter a number to convert.');
    expect(() => parseInBase('1', 1)).toThrow('The base must be a whole number from 2 to 36.');
    expect(() => parseInBase('1', 37)).toThrow('The base must be a whole number from 2 to 36.');
    expect(() => parseInBase('1', 2.5)).toThrow('The base must be a whole number from 2 to 36.');
    expect(() => parseInBase('1'.repeat(MAX_DIGITS + 1), 10)).toThrow(
      'Numbers of up to 20,000 digits can be converted.',
    );
  });

  it('converts a number at the length limit quickly', () => {
    const started = Date.now();
    const value = parseInBase('z'.repeat(MAX_DIGITS), 36);
    expect(value).toBe(36n ** BigInt(MAX_DIGITS) - 1n);
    calculate({ ...base, number: 'z'.repeat(MAX_DIGITS), from: 'other' });
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('calculate', () => {
  it('shows every common base and the extra one', () => {
    expect(rows(base)).toEqual({
      'Binary (base 2)': '11111111',
      'Octal (base 8)': '377',
      'Decimal (base 10)': '255',
      'Hexadecimal (base 16)': 'ff',
      'Base 36': '73',
    });
  });

  it('uses the custom input base and upper case', () => {
    const result = rows({ ...base, number: 'ZZ', from: 'other', fromBase: 36, uppercase: true });
    expect(result['Decimal (base 10)']).toBe('1295');
    expect(result['Hexadecimal (base 16)']).toBe('50F');
  });

  it('does not repeat a base already shown', () => {
    expect(Object.keys(rows({ ...base, alsoShow: 16 }))).toHaveLength(4);
  });

  it('reports bit length and digit count', () => {
    const stats = calculate({ ...base, number: '-256' }).sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual(['9', '3']);
    const zero = calculate({ ...base, number: '0' }).sections[0];
    expect(zero?.kind === 'stats' && zero.stats[0]?.value).toBe('0');
  });

  it('refuses a bad extra base', () => {
    expect(() => calculate({ ...base, alsoShow: 40 })).toThrow(
      'The base must be a whole number from 2 to 36.',
    );
  });
});

describe('review probes', () => {
  it('converts huge numbers quickly and round-trips', () => {
    const hex = 'f'.repeat(MAX_DIGITS);
    const start = performance.now();
    const value = parseInBase(hex, 16);
    const out = calculate({ ...base, number: hex, from: '16' });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(value).toBe(2n ** BigInt(4 * MAX_DIGITS) - 1n);
    expect(out.sections).toHaveLength(2);
    const b36 = '1z'.repeat(MAX_DIGITS / 2);
    expect(formatInBase(parseInBase(b36, 36), 36)).toBe(b36);
  });

  it('reads bases 7 and 36', () => {
    expect(parseInBase('-666', 7)).toBe(-342n);
    expect(parseInBase('ZZ', 36)).toBe(1295n);
  });

  it('refuses non-ASCII digits with a message', () => {
    expect(() => parseInBase('١٢', 10)).toThrow('is not a digit in base 10');
  });

  it('refuses a letter that only lower-cases to a digit', () => {
    // The Kelvin sign lower-cases to "k" but is not a digit, and parseInt rejects it.
    expect(() => parseInBase('K', 36)).toThrow('“K” is not a digit in base 36.');
    expect(() => parseInBase('1K', 21)).toThrow('is not a digit in base 21');
  });
});
