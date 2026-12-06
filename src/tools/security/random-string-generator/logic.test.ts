import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { CHARSETS, alphabetOf, describeStrength, generateString } from './logic';
import type { Options } from './options';

const base: Options = { charset: 'alphanumeric', custom: '', length: 24 };

const counting = () => {
  let next = 0;
  return (max: number) => next++ % max;
};

describe('built-in sets', () => {
  const expected: Record<keyof typeof CHARSETS, RegExp> = {
    alphanumeric: /^[A-Za-z0-9]+$/,
    letters: /^[A-Za-z]+$/,
    lowercase: /^[a-z0-9]+$/,
    uppercase: /^[A-Z0-9]+$/,
    digits: /^[0-9]+$/,
    hex: /^[0-9a-f]+$/,
    hexUpper: /^[0-9A-F]+$/,
    base58: /^[1-9A-HJ-NP-Za-km-z]+$/,
    urlSafe: /^[A-Za-z0-9_-]+$/,
  };

  it('have the expected sizes and no duplicates', () => {
    const sizes = Object.fromEntries(
      Object.entries(CHARSETS).map(([key, value]) => [key, new Set(value).size]),
    );
    expect(sizes).toEqual({
      alphanumeric: 62,
      letters: 52,
      lowercase: 36,
      uppercase: 36,
      digits: 10,
      hex: 16,
      hexUpper: 16,
      base58: 58,
      urlSafe: 64,
    });
    for (const [key, value] of Object.entries(CHARSETS)) expect(value.length).toBe(sizes[key]);
  });

  it('produce only their own characters', () => {
    for (const charset of Object.keys(expected) as (keyof typeof CHARSETS)[]) {
      const value = generateString({ ...base, charset, length: 500 });
      expect(value).toHaveLength(500);
      expect(value).toMatch(expected[charset]);
    }
  });

  it('use every symbol of the set (all 58 of Base58 appear in 4,000 picks)', () => {
    expect(new Set(generateString({ ...base, charset: 'base58', length: 4000 })).size).toBe(58);
  });

  it('follow the injected random source', () => {
    expect(generateString({ ...base, charset: 'hex', length: 20 }, counting())).toBe(
      '0123456789abcdef0123',
    );
  });
});

describe('custom set', () => {
  it('removes duplicates and whitespace, keeping first-seen order', () => {
    expect(alphabetOf({ charset: 'custom', custom: 'abca b\n\tc!' })).toEqual(['a', 'b', 'c', '!']);
  });

  it('treats emoji and accented letters as single symbols', () => {
    expect(alphabetOf({ charset: 'custom', custom: '👍🏽👍🏽é日🇳🇿' })).toEqual(['👍🏽', 'é', '日', '🇳🇿']);
    // A decomposed é (e + combining accent) is the same symbol as the composed one.
    expect(alphabetOf({ charset: 'custom', custom: 'e\u0301\u00e9x' })).toEqual(['\u00e9', 'x']);
    const value = generateString({ ...base, charset: 'custom', custom: '👍🏽日', length: 40 });
    expect(value.replace(/👍🏽|日/gu, '')).toBe('');
  });

  it('refuses fewer than two distinct symbols', () => {
    for (const custom of ['', '   ', 'aaaa', '\n']) {
      expect(() => generateString({ ...base, charset: 'custom', custom })).toThrow(
        'Type at least two different characters for the custom set.',
      );
    }
  });

  it('refuses more than 1,000 distinct symbols', () => {
    const many = Array.from({ length: 1001 }, (_, index) => String.fromCodePoint(0x4e00 + index));
    expect(() => alphabetOf({ charset: 'custom', custom: many.join('') })).toThrow(
      'A custom set can have at most 1000 different characters.',
    );
    expect(alphabetOf({ charset: 'custom', custom: many.slice(1).join('') })).toHaveLength(1000);
  });

  it('ignores the custom text when a built-in set is chosen', () => {
    expect(generateString({ ...base, charset: 'digits', custom: 'xy', length: 8 })).toMatch(
      /^\d{8}$/,
    );
  });

  it('is not fooled by a hostile-looking set', () => {
    const alphabet = alphabetOf({ charset: 'custom', custom: '__proto__<>"\'&' });
    expect(alphabet).toEqual(['_', 'p', 'r', 'o', 't', '<', '>', '"', "'", '&']);
  });

  it('copes with a full box of repeats, non-breaking spaces and a lone surrogate', () => {
    expect(alphabetOf({ charset: 'custom', custom: 'ab'.repeat(1000) })).toEqual(['a', 'b']);
    expect(alphabetOf({ charset: 'custom', custom: 'a b　' })).toEqual(['a', 'b']);
    const value = generateString({ ...base, charset: 'custom', custom: 'x\ud800', length: 64 });
    expect(Array.from(value).every((symbol) => symbol === 'x' || symbol === '\ud800')).toBe(true);
  });
});

describe('length', () => {
  it('works at both ends of the range', () => {
    expect(generateString({ ...base, length: 1 })).toHaveLength(1);
    expect(generateString({ ...base, length: 4096 })).toHaveLength(4096);
  });

  it('refuses lengths outside the range', () => {
    for (const length of [0, 4097, 2.5, -3]) {
      expect(() => generateString({ ...base, length })).toThrow(ToolError);
    }
    expect(() => generateString({ ...base, length: 0 })).toThrow(
      'Choose a length from 1 to 4096 characters.',
    );
  });
});

describe('describeStrength', () => {
  it('reports the set size and entropy', () => {
    expect(describeStrength({ ...base, charset: 'hex', length: 32 })).toBe(
      '16 possible characters in each position: about 128 bits of entropy.',
    );
    expect(describeStrength({ ...base, length: 22 })).toBe(
      '62 possible characters in each position: about 131 bits of entropy.',
    );
  });

  it('says nothing while the custom set is unusable', () => {
    expect(describeStrength({ ...base, charset: 'custom', custom: 'a' })).toBeNull();
  });
});
