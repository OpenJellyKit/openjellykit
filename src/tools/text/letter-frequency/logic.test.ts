import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { countLetters, indexOfCoincidence, letterFrequency, orderedLetters } from './logic';
import type { Options } from './options';

const latin: Options = { alphabet: 'latin', sort: 'count', bigrams: true };
const any: Options = { ...latin, alphabet: 'any' };

function table(readout: Readout, title: string): string[][] | undefined {
  const section = readout.sections.find(
    (part): part is Extract<ReadoutSection, { kind: 'table' }> =>
      part.kind === 'table' && part.title === title,
  );
  return section?.rows;
}

const entries = (map: Map<string, number>) => Object.fromEntries(map);

describe('counting', () => {
  it('matches known answers', () => {
    const counts = countLetters('Hello, World!', 'latin');
    expect(counts.total).toBe(10);
    expect(entries(counts.letters)).toEqual({ H: 1, E: 1, L: 3, O: 2, W: 1, R: 1, D: 1 });
    expect(entries(counts.pairs)).toEqual({
      HE: 1,
      EL: 1,
      LL: 1,
      LO: 1,
      WO: 1,
      OR: 1,
      RL: 1,
      LD: 1,
    });
  });

  it('counts every letter of a pangram', () => {
    const counts = countLetters('The quick brown fox jumps over the lazy dog', 'latin');
    expect(counts.letters.size).toBe(26);
    expect(counts.total).toBe(35);
    expect(counts.letters.get('O')).toBe(4);
  });

  it('never pairs letters across a space, digit or punctuation', () => {
    const counts = countLetters('ab c-d e1f', 'latin');
    expect(entries(counts.pairs)).toEqual({ AB: 1 });
  });

  it('folds accents in A to Z mode and sets aside other letters', () => {
    const counts = countLetters('Café ÉTÉ straße Ωμ', 'latin');
    expect(counts.letters.get('E')).toBe(4);
    expect(counts.letters.get('T')).toBe(2);
    expect(counts.ignored).toBe(3);
    // A decomposed accent is the same letter, and does not break a pair.
    expect(entries(countLetters('ét', 'latin').pairs)).toEqual({ ET: 1 });
  });

  it('counts letters of any script when asked', () => {
    const counts = countLetters('Ωmega ωμ straße 日本', 'any');
    expect(counts.letters.get('Ω')).toBe(2);
    expect(counts.letters.get('ß')).toBe(1);
    expect(counts.letters.get('日')).toBe(1);
    expect(counts.ignored).toBe(0);
    expect(counts.pairs.get('日本')).toBe(1);
  });

  it('ignores emoji, digits and whitespace', () => {
    const counts = countLetters('😀 123 \n\t 👍🏽', 'any');
    expect(counts.total).toBe(0);
  });

  it('is safe with hostile words', () => {
    const counts = countLetters('__proto__ constructor', 'latin');
    expect(counts.letters.get('P')).toBe(1);
    expect(counts.pairs.get('PR')).toBe(1);
  });
});

describe('index of coincidence', () => {
  it('matches hand-computed values', () => {
    // AABB: (2·1 + 2·1) / (4·3) = 1/3
    expect(indexOfCoincidence(countLetters('AABB', 'latin'))).toBeCloseTo(1 / 3, 10);
    expect(indexOfCoincidence(countLetters('ABCD', 'latin'))).toBe(0);
    expect(indexOfCoincidence(countLetters('A', 'latin'))).toBeNull();
  });

  it('is unchanged by a substitution cipher', () => {
    const plain = 'It was the best of times, it was the worst of times';
    const shifted = plain.replace(/[a-z]/gi, (c) =>
      String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 7) % 26) + 97),
    );
    expect(indexOfCoincidence(countLetters(shifted, 'latin'))).toBeCloseTo(
      indexOfCoincidence(countLetters(plain, 'latin')) ?? 0,
      12,
    );
  });
});

describe('readout', () => {
  it('lists letters most frequent first, ties alphabetically', () => {
    const readout = letterFrequency('banana', latin);
    expect(readout.summary).toEqual({ tone: 'info', text: '6 letters counted, 3 different.' });
    expect(table(readout, 'Letters')).toEqual([
      ['A', '3', '50.00%'],
      ['N', '2', '33.33%'],
      ['B', '1', '16.67%'],
    ]);
    expect(table(readout, 'Most common letter pairs')).toEqual([
      ['AN', '2', '40.00%'],
      ['NA', '2', '40.00%'],
      ['BA', '1', '20.00%'],
    ]);
  });

  it('lists all 26 letters alphabetically, counted or not', () => {
    const rows = table(letterFrequency('zebra', { ...latin, sort: 'letter' }), 'Letters');
    expect(rows).toHaveLength(26);
    expect(rows?.[0]).toEqual(['A', '1', '20.00%']);
    expect(rows?.[2]).toEqual(['C', '0', '0.00%']);
    expect(rows?.[25]).toEqual(['Z', '1', '20.00%']);
    const anyRows = orderedLetters(countLetters('ba', 'any'), { ...any, sort: 'letter' });
    expect(anyRows).toEqual([
      ['A', 1],
      ['B', 1],
    ]);
  });

  it('can leave out the pairs', () => {
    expect(
      table(letterFrequency('banana', { ...latin, bigrams: false }), 'Most common letter pairs'),
    ).toBeUndefined();
  });

  it('shows the headline figures', () => {
    const readout = letterFrequency('AABB', latin);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '4',
      '2',
      'A',
      '0.3333',
    ]);
  });

  it('says when there is nothing to count', () => {
    expect(letterFrequency('123 !!!', latin).summary).toEqual({
      tone: 'warn',
      text: 'There are no letters to count in this text.',
    });
    const readout = letterFrequency('Ωμ', latin);
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.sections[0]).toEqual({
      kind: 'note',
      tone: 'info',
      text: '2 letters outside A to Z, such as ß, æ or letters of other scripts, were not counted. Choose Any script to include them.',
    });
  });

  it('caps long tables and says so', () => {
    let text = '';
    for (let code = 0x4e00; code < 0x4e00 + 300; code += 1) text += String.fromCharCode(code);
    const readout = letterFrequency(text, any);
    expect(table(readout, 'Letters')).toHaveLength(200);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The 200 most common of 300 different letters are shown.',
    });
    expect(table(readout, 'Most common letter pairs')).toHaveLength(30);
  });

  it('copes with very large input', () => {
    const big = 'The quick brown fox jumps over the lazy dog. Ça va? '.repeat(40_000);
    const start = performance.now();
    const readout = letterFrequency(big, latin);
    expect(readout.summary?.text).toBe('1,560,000 letters counted, 26 different.');
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
