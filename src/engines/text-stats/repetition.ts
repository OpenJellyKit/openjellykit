import type { WordToken } from './segment';
import { s } from './strings';

let common: Set<string> | null = null;

/** Whether a lower-case word is one of the short words most texts are full of. */
export function isCommonWord(word: string): boolean {
  common ??= new Set(s.commonWords.split(/\s+/).filter(Boolean));
  return common.has(word);
}

const HAS_LETTER = /\p{L}/u;

function fold(word: string): string {
  return word.toLowerCase();
}

export type WordFrequency = { word: string; count: number; share: number };

/**
 * The most frequent words, most frequent first and ties in alphabetical order,
 * compared without regard to case. `share` is the fraction of all words.
 * Words without a letter (numbers) are left out of the ranking but count
 * towards the total.
 */
export function rankWords(
  tokens: readonly WordToken[],
  options: { limit?: number; includeCommon?: boolean; minCount?: number } = {},
): WordFrequency[] {
  const { limit = 10, includeCommon = false, minCount = 1 } = options;
  const counts = new Map<string, number>();
  for (const { word } of tokens) {
    if (!HAS_LETTER.test(word)) continue;
    const key = fold(word);
    if (!includeCommon && isCommonWord(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = tokens.length;
  return [...counts]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count, share: total ? count / total : 0 }));
}

/** Distinct words, compared without regard to case. */
export function uniqueWordCount(tokens: readonly WordToken[]): number {
  return new Set(tokens.map((token) => fold(token.word))).size;
}

export type DoubledWord = {
  /** The word as first written. */
  word: string;
  /** Times it appears in a row: 2 for "the the". */
  times: number;
  /** From the start of the first copy to the end of the last. */
  start: number;
  end: number;
};

const ONLY_WHITESPACE = /^\s+$/u;

/**
 * Words written twice or more in a row with only whitespace between them,
 * ignoring case: "the the", "is\nis". Punctuation in between ("no, no") is
 * deliberate, so it does not count.
 */
export function doubledWords(text: string, tokens: readonly WordToken[]): DoubledWord[] {
  const found: DoubledWord[] = [];
  let run: DoubledWord | null = null;
  for (let index = 1; index < tokens.length; index += 1) {
    const previous = tokens[index - 1]!;
    const current = tokens[index]!;
    const repeated =
      HAS_LETTER.test(current.word) &&
      fold(previous.word) === fold(current.word) &&
      ONLY_WHITESPACE.test(text.slice(previous.end, current.start));
    if (!repeated) {
      run = null;
      continue;
    }
    if (run && run.end === previous.end) {
      run.times += 1;
      run.end = current.end;
    } else {
      run = { word: previous.word, times: 2, start: previous.start, end: current.end };
      found.push(run);
    }
  }
  return found;
}

export type PhraseOptions = {
  /** Shortest phrase, in words. At least 2. */
  minWords: number;
  /** Longest phrase, in words. */
  maxWords: number;
  /** Fewest times a phrase must appear. At least 2. */
  minCount: number;
  /** Keep phrases made only of common words ("of the", "it is"). */
  includeCommon: boolean;
};

export type RepeatedPhrase = { phrase: string; words: number; count: number };

/** Sentence punctuation or a blank line between two words ends a run of words. */
const BREAK = /[.!?…;:]|\n[^\S\n]*\n/u;

/**
 * Phrases of `minWords` to `maxWords` words that appear at least `minCount`
 * times, compared without regard to case. A phrase never spans a sentence
 * break. A shorter phrase is left out when every one of its appearances is
 * part of a longer phrase that is listed (same count), so "at the end of"
 * does not also produce "at the end". Most frequent first, then longest.
 */
export function repeatedPhrases(
  text: string,
  tokens: readonly WordToken[],
  options: PhraseOptions,
): RepeatedPhrase[] {
  const minWords = Math.max(2, Math.floor(options.minWords));
  const maxWords = Math.max(minWords, Math.floor(options.maxWords));
  const minCount = Math.max(2, Math.floor(options.minCount));

  const runs: string[][] = [];
  let current: string[] = [];
  tokens.forEach((token, index) => {
    const previous = tokens[index - 1];
    if (previous && BREAK.test(text.slice(previous.end, token.start))) {
      runs.push(current);
      current = [];
    }
    current.push(fold(token.word));
  });
  runs.push(current);

  const counts: Map<string, number>[] = [];
  for (let size = minWords; size <= maxWords; size += 1) {
    const bySize = new Map<string, number>();
    for (const words of runs) {
      for (let start = 0; start + size <= words.length; start += 1) {
        const key = words.slice(start, start + size).join(' ');
        bySize.set(key, (bySize.get(key) ?? 0) + 1);
      }
    }
    counts.push(bySize);
  }

  const covered = new Set<string>();
  for (let size = maxWords; size > minWords; size -= 1) {
    const longer = counts[size - minWords]!;
    const shorter = counts[size - minWords - 1]!;
    for (const [phrase, count] of longer) {
      if (count < minCount) continue;
      const words = phrase.split(' ');
      for (const part of [words.slice(0, -1).join(' '), words.slice(1).join(' ')]) {
        if (shorter.get(part) === count) covered.add(part);
      }
    }
  }

  const found: RepeatedPhrase[] = [];
  for (let size = minWords; size <= maxWords; size += 1) {
    for (const [phrase, count] of counts[size - minWords]!) {
      if (count < minCount || covered.has(phrase)) continue;
      const words = phrase.split(' ');
      if (!words.some((word) => HAS_LETTER.test(word))) continue;
      if (!options.includeCommon && words.every((word) => isCommonWord(word))) continue;
      found.push({ phrase, words: size, count });
    }
  }
  return found.sort(
    (a, b) =>
      b.count - a.count ||
      b.words - a.words ||
      (a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0),
  );
}
