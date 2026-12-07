/**
 * English readability formulas. Every one of them is an estimate built on
 * counts of words, sentences, letters and syllables; syllables are counted by
 * rule, not looked up, so a long or unusual word can be off by one.
 */
import type { WordToken } from './segment';

const LATIN_LETTERS = /[^a-z]/g;
const VOWEL_GROUPS = /[aeiouy]+/g;
const CONSONANT = /[^aeiou]/;

function isAsciiConsonant(code: number): boolean {
  return code !== 97 && code !== 101 && code !== 105 && code !== 111 && code !== 117;
}

/** Estimated syllables in one English word. Never less than 1 for a word with a letter. */
export function syllables(word: string): number {
  const len = word.length;
  let letterCount = 0;
  let vowelGroups = 0;
  let inVowel = false;
  let b3 = 0;
  let b2 = 0;
  let b1 = 0;
  let b0 = 0;
  let isAscii = true;

  for (let i = 0; i < len; i += 1) {
    let code = word.charCodeAt(i);
    if (code >= 0x80) {
      isAscii = false;
      break;
    }
    if (code >= 65 && code <= 90) code += 32;
    if (code >= 97 && code <= 122) {
      letterCount += 1;
      b3 = b2;
      b2 = b1;
      b1 = b0;
      b0 = code;
      const vowel =
        code === 97 || code === 101 || code === 105 || code === 111 || code === 117 || code === 121;
      if (vowel) {
        if (!inVowel) {
          vowelGroups += 1;
          inVowel = true;
        }
      } else {
        inVowel = false;
      }
    }
  }

  if (isAscii) {
    if (letterCount === 0) return 0;
    if (letterCount <= 3) return 1;
    let count = vowelGroups;
    if (b0 === 101 && b1 !== 101) {
      const consonantLe = b1 === 108 && isAsciiConsonant(b2);
      if (!consonantLe && isAsciiConsonant(b1)) count -= 1;
    } else if (
      b0 === 115 &&
      b1 === 101 &&
      isAsciiConsonant(b2) &&
      b2 !== 115 &&
      b2 !== 120 &&
      b2 !== 122 &&
      b2 !== 99 &&
      b2 !== 103
    ) {
      if (!(b2 === 104 && (b3 === 99 || b3 === 115))) count -= 1;
    } else if (b0 === 100 && b1 === 101 && isAsciiConsonant(b2) && b2 !== 116 && b2 !== 100) {
      count -= 1;
    }
    return count > 1 ? count : 1;
  }

  const decomposed = word.toLowerCase().normalize('NFD');
  if (!/\p{L}/u.test(decomposed)) return 0;
  // A final accented e is spoken (café, résumé), so it must not be dropped as silent.
  const spokenFinalE = /é$/.test(decomposed);
  const letters = decomposed.replace(/\p{M}/gu, '').replace(LATIN_LETTERS, '');
  if (letters.length <= 3) return 1;
  let count = letters.match(VOWEL_GROUPS)?.length ?? 0;
  const last = letters.length - 1;
  const before = (back: number) => letters.charAt(last - back);
  if (letters.endsWith('e') && !spokenFinalE && !letters.endsWith('ee')) {
    const consonantLe = letters.endsWith('le') && CONSONANT.test(before(2));
    if (!consonantLe && CONSONANT.test(before(1))) count -= 1;
  } else if (letters.endsWith('es') && CONSONANT.test(before(2)) && !/[sxzcg]/.test(before(2))) {
    if (!/[cs]h$/.test(letters.slice(0, -2))) count -= 1;
  } else if (letters.endsWith('ed') && CONSONANT.test(before(2)) && !/[td]/.test(before(2))) {
    count -= 1;
  }
  return Math.max(1, count);
}

export type ReadabilityCounts = {
  /** Words that contain at least one letter. */
  words: number;
  sentences: number;
  syllables: number;
  /** Words of three syllables or more. */
  polysyllables: number;
  /** Letters and digits in those words. */
  letters: number;
};

const HAS_LETTER = /\p{L}/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/gu;

export function readabilityCounts(
  tokens: readonly WordToken[],
  sentences: number,
): ReadabilityCounts {
  const counts: ReadabilityCounts = {
    words: 0,
    sentences,
    syllables: 0,
    polysyllables: 0,
    letters: 0,
  };
  for (let t = 0; t < tokens.length; t += 1) {
    const word = tokens[t]!.word;
    let isAscii = true;
    let hasAsciiLetter = false;
    let asciiAlnum = 0;
    for (let i = 0; i < word.length; i += 1) {
      const code = word.charCodeAt(i);
      if (code >= 0x80) {
        isAscii = false;
        break;
      }
      if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
        hasAsciiLetter = true;
        asciiAlnum += 1;
      } else if (code >= 48 && code <= 57) {
        asciiAlnum += 1;
      }
    }
    if (isAscii) {
      if (!hasAsciiLetter) continue;
      const spoken = syllables(word);
      counts.words += 1;
      counts.syllables += spoken;
      if (spoken >= 3) counts.polysyllables += 1;
      counts.letters += asciiAlnum;
    } else {
      if (!HAS_LETTER.test(word)) continue;
      const spoken = syllables(word);
      counts.words += 1;
      counts.syllables += spoken;
      if (spoken >= 3) counts.polysyllables += 1;
      counts.letters += word.match(LETTER_OR_DIGIT)?.length ?? 0;
    }
  }
  return counts;
}

export type Readability = {
  /** Flesch Reading Ease: higher is easier, roughly 0 to 100. */
  fleschReadingEase: number;
  /** The four below are US school grades. */
  fleschKincaidGrade: number;
  gunningFog: number;
  /** Designed for samples of 30 sentences or more. */
  smog: number;
  colemanLiau: number;
  automatedReadabilityIndex: number;
  wordsPerSentence: number;
  syllablesPerWord: number;
};

/** The formulas, or null when there is not a single sentence with a word in it. */
export function readability(counts: ReadabilityCounts): Readability | null {
  const { words, sentences } = counts;
  if (words === 0 || sentences === 0) return null;
  const wordsPerSentence = words / sentences;
  const syllablesPerWord = counts.syllables / words;
  const lettersPer100 = (counts.letters / words) * 100;
  const sentencesPer100 = (sentences / words) * 100;
  return {
    fleschReadingEase: 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord,
    fleschKincaidGrade: 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59,
    gunningFog: 0.4 * (wordsPerSentence + 100 * (counts.polysyllables / words)),
    smog: 1.043 * Math.sqrt(counts.polysyllables * (30 / sentences)) + 3.1291,
    colemanLiau: 0.0588 * lettersPer100 - 0.296 * sentencesPer100 - 15.8,
    automatedReadabilityIndex: 4.71 * (counts.letters / words) + 0.5 * wordsPerSentence - 21.43,
    wordsPerSentence,
    syllablesPerWord,
  };
}

export type EaseBand =
  | 'veryEasy'
  | 'easy'
  | 'fairlyEasy'
  | 'standard'
  | 'fairlyDifficult'
  | 'difficult'
  | 'veryDifficult';

/** The conventional reading of a Flesch Reading Ease score. */
export function easeBand(score: number): EaseBand {
  if (score >= 90) return 'veryEasy';
  if (score >= 80) return 'easy';
  if (score >= 70) return 'fairlyEasy';
  if (score >= 60) return 'standard';
  if (score >= 50) return 'fairlyDifficult';
  if (score >= 30) return 'difficult';
  return 'veryDifficult';
}
