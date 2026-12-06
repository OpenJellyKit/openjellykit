import { afterEach, describe, expect, it, vi } from 'vitest';
import { countSentences, extractWords, measureText, topWords, wordCounterReadout } from './logic';

describe('extractWords', () => {
  it('counts ordinary prose', () => {
    expect(extractWords('The quick brown fox.')).toEqual(['The', 'quick', 'brown', 'fox']);
  });

  it('keeps hyphenated words and contractions whole', () => {
    expect(extractWords("It's a well-known state-of-the-art fact")).toEqual([
      "It's",
      'a',
      'well-known',
      'state-of-the-art',
      'fact',
    ]);
  });

  it('does not join across spaced dashes or line breaks', () => {
    expect(extractWords('yes - no')).toEqual(['yes', 'no']);
    expect(extractWords('end-\nstart')).toEqual(['end', 'start']);
  });

  it('counts numbers and ignores bare punctuation', () => {
    expect(extractWords('Version 2 costs $40 ... !!!')).toEqual(['Version', '2', 'costs', '40']);
  });

  it('segments text written without spaces', () => {
    expect(extractWords('今日は良い天気です').length).toBeGreaterThan(2);
  });
});

describe('measureText', () => {
  it('measures an empty string as all zeros', () => {
    expect(measureText('')).toMatchObject({
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 0,
      averageWordLength: 0,
      longestWord: '',
    });
    expect(measureText('   \n  ').words).toBe(0);
  });

  it('counts characters as people see them', () => {
    const metrics = measureText('héllo 👨‍👩‍👧 🇵🇹');
    expect(metrics.characters).toBe(9);
    expect(metrics.charactersNoSpaces).toBe(7);
  });

  it('counts sentences, paragraphs and lines', () => {
    const text = 'First sentence. Second one!\nStill paragraph one?\n\nParagraph two.';
    const metrics = measureText(text);
    expect(metrics.sentences).toBe(4);
    expect(metrics.paragraphs).toBe(2);
    expect(metrics.lines).toBe(4);
    expect(metrics.words).toBe(9);
  });

  it('does not treat abbreviations inside a sentence as extra words', () => {
    expect(measureText('Dr. Lee arrived at 5 p.m. today.').words).toBe(7);
  });

  it('finds the longest word and the average length', () => {
    const metrics = measureText('a bb extraordinary');
    expect(metrics.longestWord).toBe('extraordinary');
    expect(metrics.averageWordLength).toBeCloseTo(16 / 3, 5);
  });

  it('estimates reading and speaking time', () => {
    const text = Array.from({ length: 460 }, () => 'word').join(' ');
    const metrics = measureText(text);
    expect(metrics.readingSeconds).toBeCloseTo(120, 5);
    expect(metrics.speakingSeconds).toBeCloseTo((460 / 140) * 60, 5);
  });
});

describe('countSentences', () => {
  it('ignores trailing punctuation-only fragments', () => {
    expect(countSentences('Wait... what?!')).toBeGreaterThanOrEqual(1);
    expect(countSentences('...')).toBe(0);
  });
});

describe('topWords', () => {
  const text = 'The cat and the hat. The cat sat; a hat is not a cat.';

  it('ranks by frequency, skipping common words by default', () => {
    expect(topWords(text).map((entry) => [entry.word, entry.count])).toEqual([
      ['cat', 3],
      ['hat', 2],
      ['sat', 1],
    ]);
  });

  it('can include common words and reports each share of all words', () => {
    const all = topWords(text, { includeCommon: true });
    // "cat" and "the" tie on 3; ties are alphabetical.
    expect(all.slice(0, 2).map((entry) => entry.word)).toEqual(['cat', 'the']);
    expect(all[1]?.share).toBeCloseTo(3 / 14, 5);
  });

  it('respects the limit and ignores pure numbers', () => {
    expect(topWords('one two three four 2024 2024 2024', { limit: 2 })).toHaveLength(2);
    expect(topWords('2024 2024').length).toBe(0);
  });
});

describe('readout', () => {
  it('leads with the word count', () => {
    const readout = wordCounterReadout('Two words', { includeCommon: false });
    const [first] = readout.sections;
    expect(first?.kind === 'stats' && first.stats[0]).toEqual({ label: 'Words', value: '2' });
  });

  it('reports the longest word and the frequency table from one reading of the text', () => {
    const readout = wordCounterReadout('Tea, tea and extraordinary tea.', { includeCommon: false });
    const [, shape, table] = readout.sections;
    expect(shape?.kind === 'rows' && shape.rows.at(-1)).toEqual({
      label: 'Longest word',
      value: 'extraordinary',
    });
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['tea', '3', '60%'],
      ['extraordinary', '1', '20%'],
    ]);
  });
});

describe('work done per recount', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The readout is rebuilt a moment after every keystroke, so the cost of one
  // recount is what decides whether typing in a long document stutters.
  const words = 2000;
  const text = 'One fish, two fish. Red fish, blue fish! '.repeat(words / 8);

  it('reuses its segmenters instead of building one for every word', () => {
    const built = vi.spyOn(Intl, 'Segmenter');
    const readout = wordCounterReadout(text, { includeCommon: true });
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('2,000');
    // At most one each for words, characters and sentences, and none at all
    // when an earlier call already built them.
    expect(built.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('reads the whole text once per kind of count and measures each word once', () => {
    const segment = vi.spyOn(Intl.Segmenter.prototype, 'segment');
    wordCounterReadout(text, { includeCommon: true });
    // Words, characters and sentences: three passes over the full text, not a
    // second word pass for the frequency table.
    expect(segment.mock.calls.filter(([input]) => input === text)).toHaveLength(3);
    // Those three, the text without its spaces, and each word's length.
    expect(segment.mock.calls.length).toBeLessThanOrEqual(words + 4);
  });
});
