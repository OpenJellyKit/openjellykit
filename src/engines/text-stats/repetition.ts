import type { WordToken } from './segment';
import { s } from './strings';

let common: Set<string> | null = null;

/** Whether a lower-case word is one of the short words most texts are full of. */
export function isCommonWord(word: string): boolean {
  common ??= new Set(s.commonWords.split(/\s+/).filter(Boolean));
  return common.has(word);
}

const HAS_LETTER = /\p{L}/u;
const UNICODE_WS = /\s/u;

function hasLetter(word: string): boolean {
  for (let i = 0; i < word.length; i += 1) {
    const code = word.charCodeAt(i);
    if (code >= 0x80) return HAS_LETTER.test(word);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) return true;
  }
  return false;
}

function isOnlyWhitespace(text: string, from: number, to: number): boolean {
  if (from >= to) return false;
  for (let i = from; i < to; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 32 || code === 9 || code === 10 || code === 13 || code === 11 || code === 12) {
      continue;
    }
    if (code < 0x80 || !UNICODE_WS.test(text.charAt(i))) return false;
  }
  return true;
}

/** True when `[from, to)` contains sentence punctuation ([.!?…;:]) or a blank line (\n[^\S\n]*\n). */
function hasBreak(text: string, from: number, to: number): boolean {
  let sawNewline = false;
  for (let i = from; i < to; i += 1) {
    const code = text.charCodeAt(i);
    if (
      code === 46 ||
      code === 33 ||
      code === 63 ||
      code === 0x2026 ||
      code === 59 ||
      code === 58
    ) {
      return true;
    }
    if (code === 10) {
      if (sawNewline) return true;
      sawNewline = true;
    } else if (sawNewline) {
      if (code === 32 || code === 9 || code === 13 || code === 11 || code === 12) continue;
      if (code >= 0x80 && UNICODE_WS.test(text.charAt(i))) continue;
      sawNewline = false;
    }
  }
  return false;
}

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
    if (!hasLetter(word)) continue;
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
  const seen = new Set<string>();
  for (let i = 0; i < tokens.length; i += 1) seen.add(fold(tokens[i]!.word));
  return seen.size;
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
      hasLetter(current.word) &&
      fold(previous.word) === fold(current.word) &&
      isOnlyWhitespace(text, previous.end, current.start);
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

type FreqLevel = {
  counts: Int32Array;
  firstPos: Int32Array;
  prefixIds: Int32Array;
  suffixIds: Int32Array;
  covered: Uint8Array;
};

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
  if (tokens.length < minWords) return [];

  // Intern folded words into dense integer IDs and flatten runs with -1 sentinels at sentence breaks.
  const wordToId = new Map<string, number>();
  const idToWord: string[] = [];
  const unigramCount: number[] = [];
  const seq = new Int32Array(tokens.length * 2);
  let seqLen = 0;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (index > 0 && hasBreak(text, tokens[index - 1]!.end, token.start)) {
      seq[seqLen] = -1;
      seqLen += 1;
    }
    const folded = fold(token.word);
    let id = wordToId.get(folded);
    if (id === undefined) {
      id = idToWord.length;
      idToWord.push(folded);
      wordToId.set(folded, id);
      unigramCount.push(1);
    } else {
      unigramCount[id] = unigramCount[id]! + 1;
    }
    seq[seqLen] = id;
    seqLen += 1;
  }

  const vocabSize = idToWord.length;
  let curId = new Int32Array(seqLen).fill(-1);
  let nextId = new Int32Array(seqLen).fill(-1);
  let active: number[] = [];

  // Apriori seed (k = 1): only positions whose word appears >= minCount times can start a frequent phrase.
  for (let p = 0; p < seqLen; p += 1) {
    const wordId = seq[p]!;
    if (wordId >= 0 && unigramCount[wordId]! >= minCount) {
      curId[p] = wordId;
      active.push(p);
    }
  }

  let prevFreqCount = vocabSize;
  const levels = new Map<number, FreqLevel>();

  // Iterative Apriori extension: a size-gram can be frequent only if both its (size-1)-gram prefix
  // at p and suffix at p+1 were frequent at the previous level.
  for (let size = 2; size <= maxWords && active.length >= minCount; size += 1) {
    const candCounts: number[] = [];
    const candFirstPos: number[] = [];
    const candPrefix: number[] = [];
    const candSuffix: number[] = [];
    const canPack = prevFreqCount * vocabSize <= Number.MAX_SAFE_INTEGER;

    if (canPack) {
      const candMap = new Map<number, number>();
      for (let a = 0; a < active.length; a += 1) {
        const p = active[a]!;
        if (p + 1 >= seqLen) continue;
        const suffixId = curId[p + 1]!;
        if (suffixId < 0) continue;
        const prefixId = curId[p]!;
        const lastWordId = seq[p + size - 1]!;
        const key = prefixId * vocabSize + lastWordId;
        let cand = candMap.get(key);
        if (cand === undefined) {
          cand = candCounts.length;
          candMap.set(key, cand);
          candCounts.push(1);
          candFirstPos.push(p);
          candPrefix.push(prefixId);
          candSuffix.push(suffixId);
        } else {
          candCounts[cand] = candCounts[cand]! + 1;
        }
        nextId[p] = cand;
      }
    } else {
      const candMap = new Map<string, number>();
      for (let a = 0; a < active.length; a += 1) {
        const p = active[a]!;
        if (p + 1 >= seqLen) continue;
        const suffixId = curId[p + 1]!;
        if (suffixId < 0) continue;
        const prefixId = curId[p]!;
        const lastWordId = seq[p + size - 1]!;
        const key = `${prefixId}:${lastWordId}`;
        let cand = candMap.get(key);
        if (cand === undefined) {
          cand = candCounts.length;
          candMap.set(key, cand);
          candCounts.push(1);
          candFirstPos.push(p);
          candPrefix.push(prefixId);
          candSuffix.push(suffixId);
        } else {
          candCounts[cand] = candCounts[cand]! + 1;
        }
        nextId[p] = cand;
      }
    }

    const candToFreq = new Int32Array(candCounts.length).fill(-1);
    let freqCount = 0;
    for (let c = 0; c < candCounts.length; c += 1) {
      if (candCounts[c]! >= minCount) {
        candToFreq[c] = freqCount;
        freqCount += 1;
      }
    }

    if (freqCount === 0) break;

    if (size >= minWords) {
      const counts = new Int32Array(freqCount);
      const firstPos = new Int32Array(freqCount);
      const prefixIds = new Int32Array(freqCount);
      const suffixIds = new Int32Array(freqCount);
      for (let c = 0; c < candCounts.length; c += 1) {
        const fid = candToFreq[c]!;
        if (fid >= 0) {
          counts[fid] = candCounts[c]!;
          firstPos[fid] = candFirstPos[c]!;
          prefixIds[fid] = candPrefix[c]!;
          suffixIds[fid] = candSuffix[c]!;
        }
      }
      levels.set(size, {
        counts,
        firstPos,
        prefixIds,
        suffixIds,
        covered: new Uint8Array(freqCount),
      });
    }

    if (size < maxWords) {
      const nextActive: number[] = [];
      for (let a = 0; a < active.length; a += 1) {
        const p = active[a]!;
        curId[p] = -1;
        const cand = nextId[p]!;
        if (cand >= 0) {
          const fid = candToFreq[cand]!;
          nextId[p] = fid;
          if (fid >= 0) nextActive.push(p);
        }
      }
      const swap = curId;
      curId = nextId;
      nextId = swap;
      active = nextActive;
      prevFreqCount = freqCount;
    }
  }

  // Mark shorter phrases whose every occurrence is covered by a longer frequent phrase.
  for (let size = maxWords; size > minWords; size -= 1) {
    const longer = levels.get(size);
    const shorter = levels.get(size - 1);
    if (!longer || !shorter) continue;
    const lCounts = longer.counts;
    const lPre = longer.prefixIds;
    const lSuf = longer.suffixIds;
    const sCounts = shorter.counts;
    const sCov = shorter.covered;
    for (let i = 0; i < lCounts.length; i += 1) {
      const count = lCounts[i]!;
      const pre = lPre[i]!;
      if (sCounts[pre] === count) sCov[pre] = 1;
      const suf = lSuf[i]!;
      if (sCounts[suf] === count) sCov[suf] = 1;
    }
  }

  const idHasLetter = new Int8Array(vocabSize);
  const idIsCommon = new Int8Array(vocabSize);
  const wordHasLetter = (id: number): boolean => {
    let cached = idHasLetter[id]!;
    if (cached === 0) {
      cached = hasLetter(idToWord[id]!) ? 1 : -1;
      idHasLetter[id] = cached;
    }
    return cached === 1;
  };
  const wordIsCommon = (id: number): boolean => {
    let cached = idIsCommon[id]!;
    if (cached === 0) {
      cached = isCommonWord(idToWord[id]!) ? 1 : -1;
      idIsCommon[id] = cached;
    }
    return cached === 1;
  };

  const found: RepeatedPhrase[] = [];
  const phraseBuf: string[] = [];
  for (let size = minWords; size <= maxWords; size += 1) {
    const level = levels.get(size);
    if (!level) continue;
    const { counts, firstPos, covered } = level;
    for (let i = 0; i < counts.length; i += 1) {
      if (covered[i]) continue;
      const start = firstPos[i]!;
      let anyLetter = false;
      let allCommon = !options.includeCommon;
      for (let j = 0; j < size; j += 1) {
        const wid = seq[start + j]!;
        if (!anyLetter && wordHasLetter(wid)) anyLetter = true;
        if (allCommon && !wordIsCommon(wid)) allCommon = false;
      }
      if (!anyLetter || allCommon) continue;
      phraseBuf.length = size;
      for (let j = 0; j < size; j += 1) phraseBuf[j] = idToWord[seq[start + j]!]!;
      found.push({ phrase: phraseBuf.join(' '), words: size, count: counts[i]! });
    }
  }

  return found.sort(
    (a, b) =>
      b.count - a.count ||
      b.words - a.words ||
      (a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0),
  );
}
