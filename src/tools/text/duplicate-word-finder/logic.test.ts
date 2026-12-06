import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { findDuplicates, MARK_LIMIT, TABLE_ROWS } from './logic';
import { s } from './strings';

type Table = Extract<ReadoutSection, { kind: 'table' }>;

const run = (text: string, includeCommon = false) => findDuplicates(text, { includeCommon });
const tables = (readout: Readout) =>
  readout.sections.filter((section): section is Table => section.kind === 'table');

describe('findDuplicates', () => {
  it('lists each doubled word with its line and context', () => {
    const text =
      'Our office opens on Monday.\nThe the move takes two days, and we we ask you to pack.';
    const readout = run(text);
    expect(readout.summary).toEqual({ tone: 'warn', text: '2 doubled words found.' });
    const [doubled] = tables(readout);
    expect(doubled?.title).toBe(s.doubledTitle);
    expect(doubled?.rows).toEqual([
      ['2', 'The ×2', 'Our office opens on Monday. The the move takes two days, and we…'],
      ['2', 'we ×2', '…the move takes two days, and we we ask you to pack.'],
    ]);
  });

  it('marks the doubled words in a copy of the text', () => {
    const readout = run('Go go now.');
    expect(readout.sections).toContainEqual({
      kind: 'segments',
      title: s.highlightTitle,
      segments: [{ text: 'Go go', tone: 'hit' }, { text: ' now.' }],
    });
  });

  it('counts a run of three as one finding, across line breaks', () => {
    const readout = run('very\nvery very good');
    expect(readout.summary?.text).toBe('One doubled word found.');
    expect(tables(readout)[0]?.rows[0]?.slice(0, 2)).toEqual(['1', 'very ×3']);
  });

  it('numbers lines after CRLF and CR endings correctly', () => {
    const readout = run('a\r\nb\rc\nit it');
    expect(tables(readout)[0]?.rows[0]?.[0]).toBe('4');
  });

  it('does not cut an emoji in half when quoting context', () => {
    const text = `${'🙂'.repeat(20)} so so ${'🎉'.repeat(20)}`;
    const quoted = tables(run(text))[0]?.rows[0]?.[2] ?? '';
    // encodeURIComponent throws on a lone half of a surrogate pair.
    expect(() => encodeURIComponent(quoted)).not.toThrow();
    expect(quoted.startsWith('…')).toBe(true);
    expect(quoted.includes('so so')).toBe(true);
  });

  it('reports a clean text and still lists the most used words', () => {
    const readout = run('Rooms and kitchens. The kitchen has rooms; rooms are booked.');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.noneDoubled });
    const [overused] = tables(readout);
    expect(overused?.title).toBe(s.overusedTitleExcluding);
    expect(overused?.rows).toEqual([['rooms', '3', '30%']]);
  });

  it('includes common words when asked', () => {
    const [overused] = tables(run('the cat and the dog and the bird', true));
    expect(overused?.title).toBe(s.overusedTitle);
    expect(overused?.rows.map((row) => row[0])).toEqual(['the', 'and']);
  });

  it('says when no word repeats', () => {
    expect(run('One two three.').sections).toContainEqual({
      kind: 'note',
      tone: 'neutral',
      text: s.noOverused,
    });
  });

  it('says there are no words in empty or symbol-only text', () => {
    expect(run('')).toEqual({ summary: { tone: 'neutral', text: s.noWords }, sections: [] });
    expect(run('… 🙂 !!').summary?.text).toBe(s.noWords);
  });

  it('handles non-Latin scripts and case', () => {
    expect(run('Это это ошибка.').summary?.text).toBe('One doubled word found.');
  });

  it('caps the table and skips the marked copy for very long texts', () => {
    const text = 'the the cat. '.repeat(TABLE_ROWS + 10);
    const readout = run(text);
    expect(text.length).toBeGreaterThan(MARK_LIMIT / 10);
    expect(tables(readout)[0]?.rows).toHaveLength(TABLE_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.shownFirst(TABLE_ROWS, TABLE_ROWS + 10),
    });
    const long = 'word '.repeat(MARK_LIMIT / 5) + 'end end';
    expect(run(long).sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.tooLongToMark(MARK_LIMIT),
    });
  });

  it('copes with two megabytes of doubled words', () => {
    const started = performance.now();
    const readout = run('it it '.repeat(350_000));
    expect(readout.summary?.text).toBe('One doubled word found.');
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});
