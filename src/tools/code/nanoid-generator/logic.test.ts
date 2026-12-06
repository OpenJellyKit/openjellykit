import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  ALPHABETS,
  alphabetFor,
  collisionReadout,
  formatCount,
  formatProbability,
  generateId,
  log10IdsForProbability,
  log10Space,
  repeatProbability,
  secureRandomInt,
  type RandomInt,
} from './logic';
import type { Options } from './options';

const defaults: Options = { length: 21, alphabet: 'urlSafe', custom: '' };

/** Deterministic stand-in: walks through the alphabet in order. */
function counter(): RandomInt {
  let next = 0;
  return (max) => next++ % max;
}

describe('alphabets', () => {
  it('have the expected sizes and no repeats', () => {
    const sizes = Object.fromEntries(
      Object.entries(ALPHABETS).map(([key, chars]) => [key, new Set(chars).size]),
    );
    expect(sizes).toEqual({
      urlSafe: 64,
      alphanumeric: 62,
      lowercase: 36,
      hex: 16,
      digits: 10,
      unambiguous: 56,
    });
    for (const chars of Object.values(ALPHABETS)) expect(new Set(chars).size).toBe(chars.length);
    expect(ALPHABETS.unambiguous).not.toMatch(/[0Oo1Il]/);
  });

  it('keeps the URL-safe alphabet unchanged by URL encoding', () => {
    expect(encodeURIComponent(ALPHABETS.urlSafe)).toBe(ALPHABETS.urlSafe);
  });

  it('splits a custom alphabet by code point, so emoji and accents count once', () => {
    expect(alphabetFor({ alphabet: 'custom', custom: 'aé😀' })).toEqual(['a', 'é', '😀']);
  });

  it('keeps a skin-toned emoji or a combining accent whole, so no ID holds half a character', () => {
    expect(alphabetFor({ alphabet: 'custom', custom: '👍🏽x' })).toEqual(['👍🏽', 'x']);
    expect(alphabetFor({ alphabet: 'custom', custom: 'ée' })).toEqual(['é', 'e']);
    expect(generateId({ length: 3, alphabet: 'custom', custom: '👍🏽x' }, counter())).toBe('👍🏽x👍🏽');
  });

  it('refuses a custom alphabet that is too short, too long or repeats itself', () => {
    expect(() => alphabetFor({ alphabet: 'custom', custom: '' })).toThrow(
      'The alphabet needs at least two different characters.',
    );
    expect(() => alphabetFor({ alphabet: 'custom', custom: 'x' })).toThrow(ToolError);
    expect(() => alphabetFor({ alphabet: 'custom', custom: 'abca' })).toThrow(
      '“a” appears more than once in the alphabet.',
    );
    const many = Array.from({ length: 1025 }, (_, index) => String.fromCodePoint(0x4e00 + index));
    expect(() => alphabetFor({ alphabet: 'custom', custom: many.join('') })).toThrow(
      'The alphabet can have at most 1024 characters.',
    );
    expect(alphabetFor({ alphabet: 'custom', custom: many.slice(0, 1024).join('') })).toHaveLength(
      1024,
    );
  });
});

describe('generating', () => {
  it('draws each character from the alphabet', () => {
    expect(generateId({ ...defaults, length: 5, alphabet: 'hex' }, counter())).toBe('01234');
    expect(generateId({ length: 3, alphabet: 'custom', custom: '😀é' }, counter())).toBe('😀é😀');
  });

  it('makes IDs of the chosen length from the chosen alphabet', () => {
    for (const alphabet of Object.keys(ALPHABETS) as (keyof typeof ALPHABETS)[]) {
      const id = generateId({ ...defaults, alphabet });
      expect(id).toHaveLength(21);
      for (const char of id) expect(ALPHABETS[alphabet]).toContain(char);
    }
    expect(generateId({ ...defaults, length: 256 })).toHaveLength(256);
    expect(generateId({ ...defaults, length: 2 })).toHaveLength(2);
  });

  it('refuses lengths outside 2 to 256', () => {
    for (const length of [1, 257, 0, -3, 2.5, Number.NaN]) {
      expect(() => generateId({ ...defaults, length })).toThrow(
        'Choose a length from 2 to 256 characters.',
      );
    }
  });

  it('does not repeat itself in practice', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => generateId(defaults)));
    expect(ids.size).toBe(2000);
  });

  it('draws uniformly, with no modulo bias', () => {
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 50_000; i += 1) counts[secureRandomInt(10)]! += 1;
    for (const count of counts) expect(Math.abs(count - 5000)).toBeLessThan(400);
  });
});

describe('collision odds', () => {
  it('match the published figure for the default: about 1.3 × 10^18 IDs for 1%', () => {
    const log10N = log10Space(64, 21);
    expect(21 * 6).toBe(126);
    expect(10 ** log10IdsForProbability(log10N) / 1e18).toBeCloseTo(1.31, 1);
    expect(formatCount(log10IdsForProbability(log10N))).toBe('1.3 × 10^18');
  });

  it('count small spaces exactly', () => {
    // 365 "days": the classic birthday problem crosses 1% at the 4th person (1.6%).
    expect(10 ** log10IdsForProbability(Math.log10(365))).toBeCloseTo(4, 6);
    expect(repeatProbability(Math.log10(365), 23)).toBeCloseTo(0.5073, 4);
    expect(repeatProbability(Math.log10(365), 366)).toBe(1);
    expect(repeatProbability(Math.log10(365), 1)).toBe(0);
  });

  it('agree between the exact count and the estimate where both apply', () => {
    const exact = repeatProbability(13, 1_000_000);
    const approx = -Math.expm1(-(1e6 * (1e6 - 1)) / 2 / 1e13);
    expect(exact).toBeCloseTo(approx, 6);
  });

  it('stay finite for the largest space without overflowing', () => {
    const log10N = log10Space(1024, 256);
    expect(Number.isFinite(log10IdsForProbability(log10N))).toBe(true);
    expect(repeatProbability(log10N, 1e9)).toBeGreaterThanOrEqual(0);
    expect(formatProbability(repeatProbability(log10N, 1e9))).toBe('0%');
  });

  it('format probabilities readably', () => {
    expect(formatProbability(1)).toBe('practically certain');
    expect(formatProbability(0.5073)).toBe('51%');
    expect(formatProbability(0.0123)).toBe('1.2%');
    expect(formatProbability(3.7e-7)).toBe('3.7 × 10^-5%');
    expect(formatCount(Math.log10(1234))).toBe('1,234');
  });

  it('build a readout for the chosen options', () => {
    const readout = collisionReadout(defaults);
    const section = readout.sections[0];
    expect(section?.kind).toBe('rows');
    if (section?.kind !== 'rows') return;
    expect(section.rows.map((row) => row.value)).toEqual([
      '126 bits',
      'about 1.3 × 10^18',
      expect.stringMatching(/^5\.9 × 10\^-25%$/),
      expect.stringMatching(/^5\.9 × 10\^-19%$/),
    ]);
    const tiny = collisionReadout({ length: 2, alphabet: 'digits', custom: '' });
    if (tiny.sections[0]?.kind !== 'rows') throw new Error('rows expected');
    expect(tiny.sections[0].rows.map((row) => row.value)).toEqual([
      '6.6 bits',
      'about 2',
      'practically certain',
      'practically certain',
    ]);
  });
});
