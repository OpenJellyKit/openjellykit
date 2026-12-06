import { describe, expect, it } from 'vitest';
import {
  LIST_SIZE,
  buildPassphrase,
  entropyBits,
  generatePassphrase,
  secureRandomInt,
  strengthOf,
  type RandomInt,
} from './logic';
import type { Options } from './options';
import { s } from './strings';
import { WORDS } from './words';

const base: Options = { words: 6, separator: 'hyphen', capitalization: 'lower', digit: false };
const LIST = ['alpha', 'bravo', 'charlie', 'delta'];

/** Returns the given values in turn, checking each against the range asked for. */
function sequence(...values: number[]): RandomInt {
  return (max) => {
    const value = values.shift();
    if (value === undefined || value >= max) throw new Error(`no value below ${max}`);
    return value;
  };
}

describe('word list', () => {
  it('has the size the entropy figure assumes, with no repeats', () => {
    expect(WORDS).toHaveLength(LIST_SIZE);
    expect(new Set(WORDS).size).toBe(WORDS.length);
  });

  it('holds only plain lowercase words of three to nine letters', () => {
    for (const word of WORDS) expect(word).toMatch(/^[a-z]{3,9}$/);
  });

  it('gives at least ten bits per word', () => {
    expect(Math.log2(WORDS.length)).toBeGreaterThan(10);
  });
});

describe('buildPassphrase', () => {
  it('picks the words the random source chooses, in order', () => {
    const value = buildPassphrase(LIST, { ...base, words: 3 }, sequence(2, 0, 3));
    expect(value).toBe('charlie-alpha-delta');
  });

  it('uses each separator', () => {
    const expected = {
      hyphen: 'bravo-bravo-bravo',
      space: 'bravo bravo bravo',
      period: 'bravo.bravo.bravo',
      underscore: 'bravo_bravo_bravo',
      none: 'bravobravobravo',
    } as const;
    for (const [separator, value] of Object.entries(expected)) {
      const options = { ...base, words: 3, separator: separator as Options['separator'] };
      expect(buildPassphrase(LIST, options, () => 1)).toBe(value);
    }
  });

  it('applies each capitalization', () => {
    const three = { ...base, words: 3 };
    expect(buildPassphrase(LIST, { ...three, capitalization: 'title' }, () => 3)).toBe(
      'Delta-Delta-Delta',
    );
    expect(buildPassphrase(LIST, { ...three, capitalization: 'upper' }, () => 0)).toBe(
      'ALPHA-ALPHA-ALPHA',
    );
  });

  it('puts the digit after the chosen word', () => {
    const value = buildPassphrase(
      LIST,
      { ...base, words: 3, digit: true },
      sequence(0, 1, 2, 2, 7),
    );
    expect(value).toBe('alpha-bravo-charlie7');
    const first = buildPassphrase(
      LIST,
      { ...base, words: 3, digit: true },
      sequence(0, 0, 0, 0, 0),
    );
    expect(first).toBe('alpha0-alpha-alpha');
  });

  it('accepts the smallest and largest word counts and refuses others', () => {
    expect(buildPassphrase(LIST, { ...base, words: 3 }, () => 0).split('-')).toHaveLength(3);
    expect(buildPassphrase(LIST, { ...base, words: 12 }, () => 0).split('-')).toHaveLength(12);
    for (const words of [2, 13, Number.NaN, -1]) {
      expect(() => buildPassphrase(LIST, { ...base, words }, () => 0)).toThrow(s.wordCount(3, 12));
    }
  });
});

describe('generatePassphrase', () => {
  it('makes words from the bundled list with the real random source', async () => {
    const value = await generatePassphrase(base);
    const words = value.split('-');
    expect(words).toHaveLength(6);
    for (const word of words) expect(WORDS).toContain(word);
  });

  it('does not repeat itself', async () => {
    const values = new Set<string>();
    for (let i = 0; i < 200; i += 1) values.add(await generatePassphrase(base));
    expect(values.size).toBe(200);
  });
});

describe('secureRandomInt', () => {
  it('stays in range and reaches every value', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i += 1) {
      const value = secureRandomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
      seen.add(value);
    }
    expect(seen.size).toBe(7);
    expect(secureRandomInt(1)).toBe(0);
  });

  it('is close to uniform over the word list', () => {
    const counts = new Array<number>(4).fill(0);
    for (let i = 0; i < 40_000; i += 1) {
      const index = secureRandomInt(4);
      counts[index] = (counts[index] ?? 0) + 1;
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });
});

describe('entropy', () => {
  it('counts log2 of the list size per word', () => {
    expect(entropyBits({ ...base, words: 4 }, 2048)).toBe(44);
    expect(entropyBits({ ...base, words: 6 }, LIST_SIZE)).toBeCloseTo(6 * Math.log2(1803), 10);
  });

  it('adds the digit and where it goes', () => {
    expect(entropyBits({ ...base, words: 4, digit: true }, 2048)).toBeCloseTo(
      44 + Math.log2(40),
      10,
    );
  });

  it('bands the result', () => {
    expect(strengthOf(44.9)).toBe('weak');
    expect(strengthOf(45)).toBe('fair');
    expect(strengthOf(60)).toBe('strong');
    expect(strengthOf(80)).toBe('veryStrong');
    expect(strengthOf(entropyBits(base, LIST_SIZE))).toBe('strong');
  });
});
