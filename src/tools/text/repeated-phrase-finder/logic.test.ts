import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { findPhrases, TABLE_ROWS } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Table = Extract<ReadoutSection, { kind: 'table' }>;

const defaults = defaultValues(fields);
const run = (text: string, overrides: Partial<Options> = {}) =>
  findPhrases(text, { ...defaults, ...overrides });
const rows = (readout: Readout) =>
  readout.sections.find((section): section is Table => section.kind === 'table')?.rows ?? [];

describe('findPhrases', () => {
  it('starts at three to six words, twice or more', () => {
    expect(defaults).toEqual({ minWords: 3, maxWords: 6, minCount: 2, includeCommon: false });
  });

  it('finds the repeated phrases of the sample, longest version only', () => {
    const readout = run(s.sample);
    expect(rows(readout)).toEqual([
      ['at the end of the day', '6', '2'],
      ['takes less than a minute', '5', '2'],
      ['our customers want', '3', '2'],
    ]);
    expect(readout.summary).toEqual({ tone: 'info', text: '3 repeated phrases found.' });
  });

  it('takes two-word phrases and a higher minimum count', () => {
    const text = 'Fewer steps. Fewer steps! fewer steps? Our customers. Our customers.';
    expect(rows(run(text, { minWords: 2, minCount: 3 }))).toEqual([['fewer steps', '2', '3']]);
    expect(rows(run(text, { minWords: 2 }))).toEqual([
      ['fewer steps', '2', '3'],
      ['our customers', '2', '2'],
    ]);
  });

  it('hides phrases of common words unless asked', () => {
    const text = 'It is what it is. It is what it is.';
    expect(rows(run(text))).toEqual([]);
    expect(run(text).summary).toEqual({ tone: 'ok', text: s.none });
    expect(run(text).sections).toContainEqual({ kind: 'note', tone: 'info', text: s.commonHidden });
    expect(rows(run(text, { includeCommon: true }))).toEqual([['it is what it is', '5', '2']]);
  });

  it('repairs a range typed the wrong way round or out of bounds', () => {
    const text = 'red green blue red green blue';
    expect(rows(run(text, { minWords: 5, maxWords: 2 }))).toEqual([]);
    expect(rows(run(text, { minWords: 1, maxWords: 99, minCount: -4 }))).toEqual([
      ['red green blue', '3', '2'],
    ]);
    expect(rows(run(text, { minWords: Number.NaN, maxWords: Number.NaN }))).toEqual([
      ['red green blue', '3', '2'],
    ]);
  });

  it('works in other scripts and ignores case', () => {
    expect(rows(run('Добрый день всем. добрый день всем!'))).toEqual([
      ['добрый день всем', '3', '2'],
    ]);
  });

  it('says there are no words in empty or symbol-only text', () => {
    expect(run('')).toEqual({ summary: { tone: 'neutral', text: s.noWords }, sections: [] });
    expect(run('— 🙂 …').summary?.text).toBe(s.noWords);
  });

  it('caps the table', () => {
    const text = Array.from({ length: TABLE_ROWS + 20 }, (_, i) => `alpha${i} beta${i} gamma${i}.`)
      .join(' ')
      .repeat(2);
    const readout = run(text);
    expect(rows(readout)).toHaveLength(TABLE_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.shownFirst(TABLE_ROWS, TABLE_ROWS + 20),
    });
  });

  it('handles a megabyte of varied text in reasonable time', () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i % 997}x`);
    const text = Array.from({ length: 90 }, () => words.join(' ')).join('. ');
    const started = performance.now();
    run(text, { minWords: 2 });
    expect(performance.now() - started).toBeLessThan(15_000);
  });
});
