import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { analyze, formatTime, TABLE_ROWS } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields);
const run = (text: string, overrides: Partial<Options> = {}) =>
  analyze(text, { ...defaults, ...overrides });

function stat(readout: Readout, label: string): string | undefined {
  for (const section of readout.sections) {
    if (section.kind === 'stats') {
      const found = section.stats.find((entry) => entry.label === label);
      if (found) return found.value;
    }
    if (section.kind === 'rows') {
      const found = section.rows.find((entry) => entry.label === label);
      if (found) return found.value;
    }
  }
  return undefined;
}

function table(readout: Readout): Extract<ReadoutSection, { kind: 'table' }> | undefined {
  return readout.sections.find(
    (section): section is Extract<ReadoutSection, { kind: 'table' }> => section.kind === 'table',
  );
}

describe('formatTime', () => {
  it.each([
    [0, '0 sec'],
    [0.2, '1 sec'],
    [42.4, '42 sec'],
    [59.6, '1 min'],
    [61, '1 min 1 sec'],
    [3599, '59 min 59 sec'],
    [3600, '1 hr'],
    [5430, '1 hr 31 min'],
  ])('%d seconds reads as %s', (seconds, expected) => {
    expect(formatTime(seconds)).toBe(expected);
  });
});

describe('full report', () => {
  const text = 'The cat sat on the mat. The cat slept!\n\nA dog barked.';

  it('counts words, unique words, sentences and paragraphs', () => {
    const readout = run(text);
    expect(readout.summary?.text).toBe('12 words in 3 sentences.');
    expect(stat(readout, s.words)).toBe('12');
    expect(stat(readout, s.uniqueWords)).toBe('9');
    expect(stat(readout, s.sentences)).toBe('3');
    expect(stat(readout, s.paragraphs)).toBe('2');
    expect(stat(readout, s.characters)).toBe(String(text.length));
    expect(stat(readout, s.longestWord)).toBe('barked');
  });

  it('reports readability for a sentence worked by hand', () => {
    const readout = run('The cat sat on the mat.');
    expect(stat(readout, s.fleschEase)).toBe('116.1');
    expect(stat(readout, s.fleschKincaid)).toBe('-1.4');
    expect(stat(readout, s.gunningFog)).toBe('2.4');
  });

  it('lists the most used words, with or without common ones', () => {
    expect(table(run(text))?.rows[0]).toEqual(['cat', '2', '16.7%']);
    expect(table(run(text))?.title).toBe(s.topWordsTitleExcluding);
    const withCommon = table(run(text, { includeCommon: true }));
    expect(withCommon?.title).toBe(s.topWordsTitle);
    expect(withCommon?.rows[0]).toEqual(['the', '3', '25%']);
  });

  it('uses the reading and speaking speeds given, and repairs impossible ones', () => {
    const words = 'word '.repeat(460);
    expect(stat(run(words), s.readingTime)).toBe('2 min');
    expect(stat(run(words, { readingWpm: 460 }), s.readingTime)).toBe('1 min');
    expect(stat(run(words, { readingWpm: 0 }), s.readingTime)).toBe('2 min');
    expect(stat(run(words, { speakingWpm: 9999 }), s.speakingTime)).toBe('1 min 9 sec');
  });

  it('says so when there are no words', () => {
    const readout = run('🙂 … ');
    expect(readout.summary?.text).toBe(s.noWords);
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.noReadability });
  });

  it('handles accents, emoji and non-Latin scripts', () => {
    const readout = run('Café 👍🏽 naïve. Привет мир!');
    expect(stat(readout, s.words)).toBe('4');
    expect(stat(readout, s.characters)).toBe('25');
    expect(stat(readout, s.sentences)).toBe('2');
  });

  it('handles two megabytes in reasonable time', () => {
    const text = 'Plain words are read faster than long abstract ones. '.repeat(40_000);
    const started = performance.now();
    const readout = run(text);
    expect(stat(readout, s.words)).toBe('360,000');
    expect(performance.now() - started).toBeLessThan(15_000);
  });
});

describe('characters report', () => {
  it('breaks characters down and sizes the text', () => {
    const readout = run('Hi, 👋 5!', { report: 'characters' });
    expect(readout.summary?.text).toBe('8 characters.');
    expect(stat(readout, s.withoutSpaces)).toBe('6');
    expect(stat(readout, s.letters)).toBe('2');
    expect(stat(readout, s.other)).toBe('1');
    expect(stat(readout, s.codePoints)).toBe('8');
    expect(stat(readout, s.utf16)).toBe('9');
    expect(stat(readout, s.utf8)).toBe('11');
  });

  it('counts one character for a grapheme of several code points', () => {
    expect(run('🇫🇷', { report: 'characters' }).summary?.text).toBe('1 character.');
  });
});

describe('lines report', () => {
  it('counts lines, blank lines and finds the longest', () => {
    const readout = run('first\n\n  \nthe longest one\r\nlast\n', { report: 'lines' });
    expect(readout.summary?.text).toBe('6 lines, 3 of them blank.');
    expect(stat(readout, s.nonEmptyLines)).toBe('3');
    expect(stat(readout, s.longestLine)).toBe('Line 4, 15 characters');
    expect(stat(readout, s.endsWithBreak)).toBe(s.yes);
    expect(stat(readout, s.lineEndings)).toBe('LF 4, CRLF 1');
    expect(readout.sections).toContainEqual({
      kind: 'code',
      title: s.longestLineTitle,
      text: 'the longest one',
      wrap: true,
    });
  });

  it('quotes only the start of a very long line', () => {
    const readout = run('x'.repeat(5000), { report: 'lines' });
    const code = readout.sections.find((section) => section.kind === 'code');
    expect(code?.kind === 'code' && code.text.length).toBe(2001);
  });

  it('reports a single line without an ending', () => {
    const readout = run('one', { report: 'lines' });
    expect(readout.summary?.text).toBe('1 line, 0 of them blank.');
    expect(stat(readout, s.lineEndings)).toBe('None');
    expect(stat(readout, s.endsWithBreak)).toBe(s.no);
  });
});

describe('paragraphs report', () => {
  it('lists words and sentences per paragraph', () => {
    const text =
      'One two three. Four five.\n\nSix seven.\n\n\nEight nine ten eleven twelve thirteen.';
    const readout = run(text, { report: 'paragraphs' });
    expect(readout.summary?.text).toBe('3 paragraphs.');
    expect(stat(readout, s.averageWordsPerParagraph)).toBe('4.3');
    expect(stat(readout, s.longestParagraph)).toBe('Paragraph 3, 6 words');
    expect(table(readout)?.rows).toEqual([
      ['1', '5', '2', 'One two three Four five'],
      ['2', '2', '1', 'Six seven'],
      ['3', '6', '1', 'Eight nine ten eleven twelve thirteen'],
    ]);
  });

  it('shortens long previews and caps the table', () => {
    const text = Array.from({ length: TABLE_ROWS + 5 }, () => 'a b c d e f g h i j.').join('\n\n');
    const readout = run(text, { report: 'paragraphs' });
    expect(table(readout)?.rows).toHaveLength(TABLE_ROWS);
    expect(table(readout)?.rows[0]?.[3]).toBe('a b c d e f g h…');
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.shownFirst(TABLE_ROWS, TABLE_ROWS + 5),
    });
  });

  it('finds no paragraphs in blank text', () => {
    const readout = run(' \n\n ', { report: 'paragraphs' });
    expect(readout.summary?.text).toBe('0 paragraphs.');
    expect(table(readout)?.rows).toEqual([]);
  });
});

describe('sentences report', () => {
  it('counts sentences with their lengths and a grade', () => {
    const readout = run('I came. I saw the city at night! Did I win?', { report: 'sentences' });
    expect(readout.summary?.text).toBe('3 sentences.');
    expect(stat(readout, s.wordsPerSentence)).toBe('3.7');
    expect(stat(readout, s.longestSentence)).toBe('Sentence 2, 6 words');
    expect(stat(readout, s.shortestSentence)).toBe('Sentence 1, 2 words');
    expect(stat(readout, s.fleschKincaid)).toBeDefined();
    expect(table(readout)?.rows.map((row) => row[1])).toEqual(['2', '6', '3']);
  });

  it('has no grade and no extremes without sentences', () => {
    const readout = run('—', { report: 'sentences' });
    expect(readout.summary?.text).toBe('0 sentences.');
    expect(stat(readout, s.fleschKincaid)).toBeUndefined();
    expect(stat(readout, s.longestSentence)).toBeUndefined();
  });
});

describe('reading report', () => {
  it('gives reading and speaking time at the chosen speeds', () => {
    const words = 'word '.repeat(700);
    const readout = run(words, { report: 'reading', readingWpm: 350, speakingWpm: 140 });
    expect(readout.summary?.text).toBe('About 2 min to read and 5 min to say aloud.');
    expect(stat(readout, s.words)).toBe('700');
  });

  it('gives zero for no words', () => {
    expect(run('', { report: 'reading' }).summary?.text).toBe(
      'About 0 sec to read and 0 sec to say aloud.',
    );
  });
});
