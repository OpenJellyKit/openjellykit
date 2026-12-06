import { describe, expect, it } from 'vitest';
import type { PdfTextPage, TextRun } from '@/engines/pdf-text';
import type { ReadoutSection } from '@/lib/readout';
import {
  countableText,
  countPage,
  MAX_TABLE_ROWS,
  wordCountReadout,
  type PageCount,
} from './logic';

function run(text: string, y: number, eol = true): TextRun {
  return { text, x: 72, y, width: text.length * 5, size: 10, eol, rtl: false, horizontal: true };
}

const page = (number: number, ...lines: string[]): PdfTextPage => ({
  number,
  runs: lines.map((line, index) => run(line, 700 - index * 12)),
});

function section<K extends ReadoutSection['kind']>(
  sections: readonly ReadoutSection[],
  kind: K,
): Extract<ReadoutSection, { kind: K }> | undefined {
  return sections.find((item): item is Extract<ReadoutSection, { kind: K }> => item.kind === kind);
}

describe('countableText', () => {
  it('turns line breaks into spaces and closes words hyphenated at a line end', () => {
    expect(countableText(page(1, 'An exam-', 'ple of a well-', 'Known thing'))).toBe(
      'An example of a well- Known thing',
    );
  });
});

describe('countPage', () => {
  it('counts words and characters on a page', () => {
    // 9 words; 44 characters with the line break read as a space.
    expect(countPage(page(4, 'The quick brown fox jumps', 'over the lazy dog.'))).toEqual({
      number: 4,
      words: 9,
      characters: 44,
      charactersNoSpaces: 36,
    });
  });

  it('counts a word split by a hyphen at a line end once', () => {
    expect(countPage(page(1, 'An exam-', 'ple')).words).toBe(2);
  });

  it('counts accented letters, emoji and astral characters as people see them', () => {
    const counted = countPage(page(1, 'Crème brûlée 👩‍👩‍👧 𝔸'));
    // 𝔸 is a letter, so a word; the emoji is not.
    expect(counted.words).toBe(3);
    // C r è m e _ b r û l é e _ 👩‍👩‍👧 _ 𝔸
    expect(counted.characters).toBe(16);
    expect(counted.charactersNoSpaces).toBe(13);
  });

  it('counts words in scripts without spaces', () => {
    expect(countPage(page(1, '日本語の文章です')).words).toBeGreaterThan(1);
    expect(countPage(page(1, 'Привет мир')).words).toBe(2);
  });

  it('counts an empty page as nothing', () => {
    expect(countPage({ number: 2, runs: [] })).toEqual({
      number: 2,
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
    });
  });
});

describe('wordCountReadout', () => {
  const pages: PageCount[] = [
    { number: 1, words: 300, characters: 1800, charactersNoSpaces: 1500 },
    { number: 2, words: 0, characters: 0, charactersNoSpaces: 0 },
    { number: 3, words: 160, characters: 900, charactersNoSpaces: 760 },
  ];

  it('totals every page and gives the reading time at the chosen pace', () => {
    const readout = wordCountReadout(pages, { readingWpm: 230 });
    expect(readout.summary).toEqual({ tone: 'ok', text: '460 words on 3 pages' });
    const stats = section(readout.sections, 'stats')?.stats ?? [];
    expect(stats.map((stat) => [stat.label, stat.value])).toEqual([
      ['Words', '460'],
      ['Characters', '2,700'],
      ['Characters without spaces', '2,260'],
      ['Pages', '3'],
      ['Words per page', '153'],
      ['Reading time', '2 min'],
    ]);
    expect(stats[5]?.hint).toBe('At 230 words per minute');
  });

  it('follows the reading speed, kept within 50 to 1000', () => {
    const time = (wpm: number) =>
      section(wordCountReadout(pages, { readingWpm: wpm }).sections, 'stats')?.stats[5]?.value;
    expect(time(100)).toBe('4 min 36 s');
    expect(time(1000)).toBe('28 s');
    expect(time(5000)).toBe('28 s');
    expect(time(1)).toBe('9 min 12 s');
  });

  it('notes pages with no text and lists every page', () => {
    const readout = wordCountReadout(pages, { readingWpm: 230 });
    expect(section(readout.sections, 'note')?.text).toBe(
      '1 page had no text. Scanned or image-only pages are not counted.',
    );
    const table = section(readout.sections, 'table');
    expect(table?.columns).toEqual(['Page', 'Words', 'Characters', 'Characters without spaces']);
    expect(table?.rows).toEqual([
      ['1', '300', '1,800', '1,500'],
      ['2', '0', '0', '0'],
      ['3', '160', '900', '760'],
    ]);
  });

  it('warns instead of reporting zeros when there is no text at all', () => {
    const readout = wordCountReadout(
      [{ number: 1, words: 0, characters: 0, charactersNoSpaces: 0 }],
      { readingWpm: 230 },
    );
    expect(readout.summary).toEqual({ tone: 'warn', text: 'No text found on 1 page' });
    expect(readout.sections).toHaveLength(1);
    expect(section(readout.sections, 'note')?.text).toContain('Image to Text');
  });

  it('lists the first pages of a very long document and says so', () => {
    const many: PageCount[] = Array.from({ length: 2000 }, (_, index) => ({
      number: index + 1,
      words: 250,
      characters: 1500,
      charactersNoSpaces: 1250,
    }));
    const readout = wordCountReadout(many, { readingWpm: 250 });
    expect(readout.summary?.text).toBe('500,000 words on 2,000 pages');
    expect(section(readout.sections, 'table')?.rows).toHaveLength(MAX_TABLE_ROWS);
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 500 of 2,000 pages. The totals above cover every page.',
    });
    expect(section(readout.sections, 'stats')?.stats[5]?.value).toBe('33 h 20 min');
  });
});
