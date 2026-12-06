import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Counts = {
  /** Letter (upper case where the script has case) to count. */
  letters: Map<string, number>;
  /** Two letters in a row inside a word, written together, to count. */
  pairs: Map<string, number>;
  total: number;
  /** Letters left out because they are not A to Z (A to Z mode only). */
  ignored: number;
};

const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MAX_LETTER_ROWS = 200;
const MAX_PAIR_ROWS = 30;
const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/** The key a letter is counted under, or null when it is not a letter at all. */
function keyOf(char: string, alphabet: Options['alphabet']): string | 'ignored' | null {
  const code = char.charCodeAt(0);
  if (code < 0x80) {
    const upper = code & ~0x20;
    return upper >= 65 && upper <= 90 ? String.fromCharCode(upper) : null;
  }
  if (!LETTER.test(char)) return null;
  if (alphabet === 'latin') {
    const base = (char.normalize('NFD')[0] ?? '').toUpperCase();
    return base.length === 1 && base >= 'A' && base <= 'Z' ? base : 'ignored';
  }
  const upper = char.toUpperCase();
  // Where upper-casing makes more than one letter (ß to SS), keep the letter itself.
  return Array.from(upper).length === 1 ? upper : char.toLowerCase();
}

/** Counts letters and letter pairs. Case is ignored; pairs never span a non-letter. */
export function countLetters(text: string, alphabet: Options['alphabet']): Counts {
  const letters = new Map<string, number>();
  const pairs = new Map<string, number>();
  let total = 0;
  let ignored = 0;
  let previous: string | null = null;
  for (const char of text.normalize('NFC')) {
    const key = keyOf(char, alphabet);
    if (key === null) {
      // A combining mark left over after normalisation belongs to the letter before it.
      if (!MARK.test(char)) previous = null;
      continue;
    }
    if (key === 'ignored') {
      ignored += 1;
      previous = null;
      continue;
    }
    total += 1;
    bump(letters, key);
    if (previous !== null) bump(pairs, previous + key);
    previous = key;
  }
  return { letters, pairs, total, ignored };
}

/**
 * The chance that two letters drawn at random from the text are the same.
 * Near 0.067 for English and 0.038 for uniformly random letters, which helps
 * tell a substitution cipher from a polyalphabetic one.
 */
export function indexOfCoincidence(counts: Counts): number | null {
  if (counts.total < 2) return null;
  let sum = 0;
  for (const n of counts.letters.values()) sum += n * (n - 1);
  return sum / (counts.total * (counts.total - 1));
}

const byCount = (a: [string, number], b: [string, number]) =>
  b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/** Rows in the chosen order. A to Z alphabetical lists all 26, counted or not. */
export function orderedLetters(counts: Counts, options: Options): [string, number][] {
  if (options.sort === 'letter') {
    if (options.alphabet === 'latin') {
      return Array.from(LATIN, (letter) => [letter, counts.letters.get(letter) ?? 0]);
    }
    return [...counts.letters].sort((a, b) => a[0].localeCompare(b[0]));
  }
  return [...counts.letters].sort(byCount);
}

function share(count: number, total: number): string {
  return s.percent(total === 0 ? 0 : (count / total) * 100);
}

/** The tool's readout for a text and the chosen options. */
export function letterFrequency(text: string, options: Options): Readout {
  const counts = countLetters(text, options.alphabet);
  const ignoredNote: ReadoutSection[] =
    counts.ignored > 0 ? [{ kind: 'note', tone: 'info', text: s.ignored(counts.ignored) }] : [];
  if (counts.total === 0) {
    return { summary: { tone: 'warn', text: s.noLetters }, sections: ignoredNote };
  }
  const ranked = [...counts.letters].sort(byCount);
  const top = ranked[0];
  const ic = indexOfCoincidence(counts);
  const letters = orderedLetters(counts, options);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      title: s.overview,
      stats: [
        { label: s.lettersCounted, value: formatNumber(counts.total, 0) },
        { label: s.distinct, value: formatNumber(counts.letters.size, 0) },
        ...(top
          ? [
              {
                label: s.mostCommon,
                value: top[0],
                hint: s.mostCommonHint(share(top[1], counts.total)),
              },
            ]
          : []),
        ...(ic === null
          ? []
          : [{ label: s.coincidence, value: formatFixed(ic, 4), hint: s.coincidenceHint }]),
      ],
    },
    {
      kind: 'table',
      title: s.letterTable,
      columns: [s.letterColumn, s.countColumn, s.shareColumn],
      rows: letters
        .slice(0, MAX_LETTER_ROWS)
        .map(([letter, count]) => [letter, formatNumber(count, 0), share(count, counts.total)]),
      numeric: [1, 2],
    },
  ];
  if (letters.length > MAX_LETTER_ROWS) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.lettersShown(MAX_LETTER_ROWS, letters.length),
    });
  }
  if (options.bigrams && counts.pairs.size > 0) {
    let pairsCounted = 0;
    for (const n of counts.pairs.values()) pairsCounted += n;
    const pairs = [...counts.pairs].sort(byCount);
    sections.push({
      kind: 'table',
      title: s.pairTable,
      columns: [s.pairColumn, s.countColumn, s.shareColumn],
      rows: pairs
        .slice(0, MAX_PAIR_ROWS)
        .map(([pair, count]) => [pair, formatNumber(count, 0), share(count, pairsCounted)]),
      numeric: [1, 2],
    });
    if (pairs.length > MAX_PAIR_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.pairsShown(MAX_PAIR_ROWS, pairs.length),
      });
    }
  }
  return {
    summary: { tone: 'info', text: s.summary(counts.total, counts.letters.size) },
    sections: [...sections, ...ignoredNote],
  };
}
