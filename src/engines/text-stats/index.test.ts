import { describe, expect, it } from 'vitest';
import {
  characterStats,
  doubledWords,
  easeBand,
  graphemeCount,
  isCommonWord,
  lineStats,
  paragraphSpans,
  rankWords,
  readability,
  readabilityCounts,
  repeatedPhrases,
  secondsFor,
  sentenceSpans,
  splitLines,
  syllables,
  tokensPerSpan,
  uniqueWordCount,
  wordTokens,
} from './index';

const MODES = [
  ['segmenter', {}],
  ['fallback', { segmenter: false }],
] as const;

const words = (text: string, options = {}) => wordTokens(text, options).map((token) => token.word);
const sentences = (text: string, options = {}) =>
  sentenceSpans(text, options).map((span) => text.slice(span.start, span.end));

describe.each(MODES)('words (%s)', (_, options) => {
  it('keeps hyphenated compounds and contractions whole', () => {
    expect(words("Well-known state-of-the-art don't stop", options)).toEqual([
      'Well-known',
      'state-of-the-art',
      "don't",
      'stop',
    ]);
  });

  it('records where each word sits', () => {
    const [first, second] = wordTokens('  café  naïve', options);
    expect(first).toEqual({ word: 'café', start: 2, end: 6 });
    expect(second).toEqual({ word: 'naïve', start: 8, end: 13 });
  });

  it('separates words joined by a dash with spaces or a double hyphen', () => {
    expect(words('wait -- what - no', options)).toEqual(['wait', 'what', 'no']);
  });

  it('finds no words in empty, blank or symbol-only text', () => {
    expect(words('', options)).toEqual([]);
    expect(words(' \n\t ', options)).toEqual([]);
    expect(words('👍 … — !!', options)).toEqual([]);
  });
});

describe('words in scripts without spaces', () => {
  it('splits Japanese into words with the segmenter', () => {
    const found = words('東京へ行きます');
    expect(found.length).toBeGreaterThan(1);
    expect(found.join('')).toBe('東京へ行きます');
  });
});

describe('graphemeCount', () => {
  it('counts what a reader sees as one character once', () => {
    expect(graphemeCount('👍🏽🇫🇷é')).toBe(3);
  });

  it('falls back to code points', () => {
    expect(graphemeCount('👍🏽🇫🇷é', { segmenter: false })).toBe(6);
  });

  it('is zero for empty text', () => {
    expect(graphemeCount('')).toBe(0);
  });
});

describe('characterStats', () => {
  it('classifies every character and sizes the text in each encoding', () => {
    expect(characterStats('Hi, 👋 5!\n')).toEqual({
      characters: 9,
      withoutWhitespace: 6,
      whitespace: 3,
      letters: 2,
      digits: 1,
      punctuation: 2,
      other: 1,
      codePoints: 9,
      utf16Units: 10,
      utf8Bytes: 12,
    });
  });

  it('counts an accented letter as one letter however it is stored', () => {
    const composed = characterStats('é');
    const decomposed = characterStats('é');
    expect(composed.characters).toBe(1);
    expect(decomposed.characters).toBe(1);
    expect(decomposed.letters).toBe(1);
    expect(composed.utf8Bytes).toBe(2);
    expect(decomposed.utf8Bytes).toBe(3);
    expect(decomposed.codePoints).toBe(2);
  });

  it('sizes UTF-8 exactly as an encoder does, lone surrogates included', () => {
    const samples = ['', 'ascii', 'ñandú', '日本語', '𝄞 clef', '👨‍👩‍👧', 'x\ud800y', '\udc00'];
    for (const sample of samples) {
      expect(characterStats(sample).utf8Bytes).toBe(new TextEncoder().encode(sample).length);
    }
  });

  it('is all zero for empty text', () => {
    expect(Object.values(characterStats('')).every((value) => value === 0)).toBe(true);
  });

  it('measures two megabytes quickly', () => {
    const text = 'The quick brown fox, 42 times! 🦊\n'.repeat(60_000);
    const started = performance.now();
    const stats = characterStats(text);
    expect(stats.characters).toBe(33 * 60_000);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe('lines', () => {
  it('counts blank and non-empty lines and finds the longest', () => {
    expect(lineStats('a\n\n  \nlongest line\nshort')).toEqual({
      total: 5,
      nonEmpty: 3,
      blank: 2,
      longest: { number: 4, characters: 12, text: 'longest line' },
      averageCharacters: (1 + 12 + 5) / 3,
      endsWithLineBreak: false,
      endings: { lf: 4, crlf: 0, cr: 0 },
    });
  });

  it('counts the empty line after a final line break, as an editor shows it', () => {
    const stats = lineStats('one\ntwo\n');
    expect(stats.total).toBe(3);
    expect(stats.blank).toBe(1);
    expect(stats.endsWithLineBreak).toBe(true);
  });

  it('splits at every kind of line ending', () => {
    expect(splitLines('a\r\nb\rc\nd')).toEqual(['a', 'b', 'c', 'd']);
    expect(lineStats('a\r\nb\rc\nd').endings).toEqual({ lf: 1, crlf: 1, cr: 1 });
  });

  it('measures line length in characters a reader sees, keeping the first of a tie', () => {
    const stats = lineStats('🇫🇷🇫🇷🇫🇷\nabc\nxyz1');
    expect(stats.longest).toEqual({ number: 3, characters: 4, text: 'xyz1' });
    expect(lineStats('ab\ncd').longest?.number).toBe(1);
  });

  it('has no lines in empty text', () => {
    expect(lineStats('')).toMatchObject({ total: 0, nonEmpty: 0, blank: 0, longest: null });
  });
});

describe.each(MODES)('sentences (%s)', (_, options) => {
  it('splits at sentence punctuation', () => {
    expect(sentences('Hello there. How are you? Fine!', options)).toEqual([
      'Hello there.',
      'How are you?',
      'Fine!',
    ]);
  });

  it('joins a sentence wrapped onto the next line', () => {
    expect(sentences('This is a\nwrapped sentence. Next one.', options)).toEqual([
      'This is a\nwrapped sentence.',
      'Next one.',
    ]);
  });

  it('treats a heading without a full stop as a sentence of its own', () => {
    expect(sentences('Results\n\nThe test passed.', options)).toEqual([
      'Results',
      'The test passed.',
    ]);
  });

  it('ignores pieces with no letter or digit', () => {
    expect(sentences('… !!! —', options)).toEqual([]);
    expect(sentences('', options)).toEqual([]);
  });
});

describe('paragraphs', () => {
  it('splits at blank lines of any line ending', () => {
    const text = 'One.\n\n\nTwo\nlines.\r\n  \r\nThree';
    expect(paragraphSpans(text).map((span) => text.slice(span.start, span.end))).toEqual([
      'One.',
      'Two\nlines.',
      'Three',
    ]);
  });

  it('finds none in blank text', () => {
    expect(paragraphSpans('  \n\n \t')).toEqual([]);
  });

  it('assigns words to the spans that hold them', () => {
    const text = 'a b\n\nc\n\nd e f';
    expect(tokensPerSpan(paragraphSpans(text), wordTokens(text))).toEqual([2, 1, 3]);
    expect(tokensPerSpan([], wordTokens(text))).toEqual([]);
  });
});

describe('syllables', () => {
  it.each([
    ['the', 1],
    ['cat', 1],
    ['make', 1],
    ['makes', 1],
    ['table', 2],
    ['whale', 1],
    ['free', 1],
    ['agree', 2],
    ['jumped', 1],
    ['played', 1],
    ['wanted', 2],
    ['boxes', 2],
    ['matches', 2],
    ['reading', 2],
    ['beautiful', 3],
    ['syllable', 3],
    ['café', 2],
    ['Résumé', 3],
    ['東京', 1],
    ['42', 0],
  ])('%s has %i', (word, expected) => {
    expect(syllables(word)).toBe(expected);
  });
});

describe('readability', () => {
  it('matches the formulas worked by hand for a simple sentence', () => {
    const text = 'The cat sat on the mat.';
    const counts = readabilityCounts(wordTokens(text), sentenceSpans(text).length);
    expect(counts).toEqual({ words: 6, sentences: 1, syllables: 6, polysyllables: 0, letters: 17 });
    const scores = readability(counts)!;
    expect(scores.fleschReadingEase).toBeCloseTo(116.145, 6);
    expect(scores.fleschKincaidGrade).toBeCloseTo(-1.45, 6);
    expect(scores.gunningFog).toBeCloseTo(2.4, 6);
    expect(scores.smog).toBeCloseTo(3.1291, 6);
    expect(scores.colemanLiau).toBeCloseTo(0.0588 * (1700 / 6) - 0.296 * (100 / 6) - 15.8, 6);
    expect(scores.automatedReadabilityIndex).toBeCloseTo(4.71 * (17 / 6) + 3 - 21.43, 6);
  });

  it('scores long words and sentences as harder', () => {
    const easy = 'We ran. We sat. We ate.';
    const hard =
      'Institutional considerations notwithstanding, comprehensive organisational restructuring necessitates extraordinary deliberation.';
    const score = (text: string) =>
      readability(readabilityCounts(wordTokens(text), sentenceSpans(text).length))!;
    expect(score(easy).fleschReadingEase).toBeGreaterThan(90);
    expect(score(hard).fleschReadingEase).toBeLessThan(0);
    expect(score(hard).fleschKincaidGrade).toBeGreaterThan(score(easy).fleschKincaidGrade + 10);
    expect(score(hard).smog).toBeGreaterThan(score(easy).smog);
  });

  it('skips numbers when counting words', () => {
    const counts = readabilityCounts(wordTokens('Buy 12 eggs.'), 1);
    expect(counts.words).toBe(2);
  });

  it('gives no scores without a word or a sentence', () => {
    expect(readability(readabilityCounts([], 0))).toBeNull();
    expect(readability(readabilityCounts(wordTokens('hello'), 0))).toBeNull();
  });

  it.each([
    [100, 'veryEasy'],
    [90, 'veryEasy'],
    [89.9, 'easy'],
    [75, 'fairlyEasy'],
    [60, 'standard'],
    [55, 'fairlyDifficult'],
    [30, 'difficult'],
    [-20, 'veryDifficult'],
  ] as const)('reads a score of %d as %s', (score, band) => {
    expect(easeBand(score)).toBe(band);
  });
});

describe('secondsFor', () => {
  it('turns a word count and a pace into seconds', () => {
    expect(secondsFor(230, 230)).toBe(60);
    expect(secondsFor(115, 230)).toBe(30);
    expect(secondsFor(0, 230)).toBe(0);
    expect(secondsFor(100, 0)).toBe(0);
    expect(secondsFor(100, Number.NaN)).toBe(0);
  });
});

describe('rankWords', () => {
  const tokens = wordTokens('The cat and the Cat. A dog, a DOG, a dog! 7 7 7 7');

  it('ranks without regard to case, leaving out common words and numbers', () => {
    expect(rankWords(tokens)).toEqual([
      { word: 'dog', count: 3, share: 3 / 15 },
      { word: 'cat', count: 2, share: 2 / 15 },
    ]);
  });

  it('includes common words on request, breaking ties alphabetically', () => {
    expect(rankWords(tokens, { includeCommon: true, limit: 3 }).map((entry) => entry.word)).toEqual(
      ['a', 'dog', 'cat'],
    );
  });

  it('applies a minimum count', () => {
    expect(rankWords(tokens, { minCount: 3 }).map((entry) => entry.word)).toEqual(['dog']);
  });

  it('copes with a word named like an object property', () => {
    expect(rankWords(wordTokens('__proto__ constructor constructor'))[0]).toMatchObject({
      word: 'constructor',
      count: 2,
    });
  });

  it('counts distinct words', () => {
    expect(uniqueWordCount(tokens)).toBe(6);
    expect(isCommonWord('the')).toBe(true);
    expect(isCommonWord('cat')).toBe(false);
  });
});

describe('doubledWords', () => {
  const text = 'This is the the best.\nIt it works. No, no. Very very\nvery good is\nis 1 1';

  it('finds words repeated with only whitespace between, ignoring case', () => {
    const found = doubledWords(text, wordTokens(text));
    expect(found.map(({ word, times }) => [word, times])).toEqual([
      ['the', 2],
      ['It', 2],
      ['Very', 3],
      ['is', 2],
    ]);
    const [first] = found;
    expect(text.slice(first!.start, first!.end)).toBe('the the');
  });

  it('finds nothing in text without repeats', () => {
    expect(doubledWords('', [])).toEqual([]);
    const plain = 'One two three, three? No.';
    expect(doubledWords(plain, wordTokens(plain))).toEqual([]);
  });
});

describe('repeatedPhrases', () => {
  const options = { minWords: 2, maxWords: 6, minCount: 2, includeCommon: true };

  it('lists the longest phrase that repeats and hides the pieces inside it', () => {
    const text = 'At the end of the day. At the end of the day we rest. at the end';
    expect(repeatedPhrases(text, wordTokens(text), options)).toEqual([
      { phrase: 'at the end', words: 3, count: 3 },
      { phrase: 'at the end of the day', words: 6, count: 2 },
    ]);
  });

  it('never runs a phrase across a sentence break', () => {
    const text = 'Go home. Now go home now.';
    expect(repeatedPhrases(text, wordTokens(text), options)).toEqual([
      { phrase: 'go home', words: 2, count: 2 },
    ]);
  });

  it('leaves out phrases of common words only unless asked', () => {
    const text = 'One of the best and one of the worst.';
    expect(repeatedPhrases(text, wordTokens(text), { ...options, includeCommon: false })).toEqual(
      [],
    );
    expect(repeatedPhrases(text, wordTokens(text), options)).toEqual([
      { phrase: 'one of the', words: 3, count: 2 },
    ]);
  });

  it('respects the length range and the minimum count', () => {
    const text = 'red fox red fox red fox. big blue sky big blue sky';
    const found = repeatedPhrases(text, wordTokens(text), {
      ...options,
      minWords: 3,
      maxWords: 3,
      minCount: 2,
    });
    expect(found).toEqual(
      [
        { phrase: 'fox red fox', words: 3, count: 2 },
        { phrase: 'red fox red', words: 3, count: 2 },
        { phrase: 'big blue sky', words: 3, count: 2 },
      ].sort((a, b) => (a.phrase < b.phrase ? -1 : 1)),
    );
    expect(
      repeatedPhrases(text, wordTokens(text), { ...options, minCount: 4 }).map((p) => p.phrase),
    ).toEqual([]);
  });

  it('clamps nonsense settings to sensible ones', () => {
    const text = 'a b a b';
    expect(
      repeatedPhrases(text, wordTokens(text), {
        minWords: 0,
        maxWords: -3,
        minCount: 0,
        includeCommon: true,
      }),
    ).toEqual([{ phrase: 'a b', words: 2, count: 2 }]);
  });

  it('handles a megabyte of one word repeated without stalling', () => {
    const text = 'buffalo '.repeat(130_000);
    const started = performance.now();
    const found = repeatedPhrases(text, wordTokens(text), options);
    expect(found.map((phrase) => phrase.count)).toEqual([
      129_999, 129_998, 129_997, 129_996, 129_995,
    ]);
    expect(performance.now() - started).toBeLessThan(8_000);
  });

  it('prunes unique n-grams cleanly on a long multi-sentence document', () => {
    const filler = Array.from({ length: 1500 }, (_, i) => `word${i} term${i}.`).join(' ');
    const text = `${filler} Quick brown fox jumps. ${filler} Quick brown fox jumps. Quick brown fox.`;
    const found = repeatedPhrases(text, wordTokens(text), {
      minWords: 2,
      maxWords: 5,
      minCount: 2,
      includeCommon: true,
    });
    expect(found.slice(0, 2)).toEqual([
      { phrase: 'quick brown fox', words: 3, count: 3 },
      { phrase: 'quick brown fox jumps', words: 4, count: 2 },
    ]);
  });
});

describe('ASCII fast path parity', () => {
  it('counts ASCII symbols, punctuation, digits, letters and CRLF identically in both modes', () => {
    const ascii = 'Ab1! $+=<>^`|~\r\n\t';
    expect(characterStats(ascii)).toEqual({
      characters: 16,
      withoutWhitespace: 13,
      whitespace: 3,
      letters: 2,
      digits: 1,
      punctuation: 1,
      other: 9,
      codePoints: 17,
      utf16Units: 17,
      utf8Bytes: 17,
    });
    expect(characterStats(ascii, { segmenter: false })).toEqual({
      characters: 17,
      withoutWhitespace: 13,
      whitespace: 4,
      letters: 2,
      digits: 1,
      punctuation: 1,
      other: 9,
      codePoints: 17,
      utf16Units: 17,
      utf8Bytes: 17,
    });
  });
});
