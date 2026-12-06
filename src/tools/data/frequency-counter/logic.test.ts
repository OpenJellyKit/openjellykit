import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import type { ReadoutSection } from '@/lib/readout';
import {
  countValues,
  extractValues,
  inspectFrequencies,
  SHOWN_ROWS,
  type FrequencyOptions,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const opts = (over: Partial<FrequencyOptions> = {}): FrequencyOptions => ({
  ...defaultValues(fields),
  ...over,
});

const pairs = (values: string[], over: Partial<FrequencyOptions> = {}) =>
  countValues(values, opts(over)).entries.map((entry) => [entry.value, entry.count]);

const table = (sections: ReadoutSection[]) => {
  const found = sections.find((section) => section.kind === 'table');
  if (!found || found.kind !== 'table') throw new Error('no table');
  return found;
};

describe('extractValues', () => {
  it('splits lines, trimming and skipping blanks by default', async () => {
    expect(await extractValues(' a \r\nb\n\n  \na\n', opts())).toEqual(['a', 'b', 'a']);
    expect(await extractValues('a\n\nb\n', opts({ trim: false, skipBlank: false }))).toEqual([
      'a',
      '',
      'b',
    ]);
  });

  it('splits on commas and line breaks', async () => {
    expect(await extractValues('red, green,red\nblue', opts({ split: 'comma' }))).toEqual([
      'red',
      'green',
      'red',
      'blue',
    ]);
  });

  it('does not count the final line break of a comma list as an empty value', async () => {
    const off = opts({ split: 'comma', trim: false, skipBlank: false });
    expect(await extractValues('a,b\nc\n', off)).toEqual(['a', 'b', 'c']);
    expect(await extractValues('a,,b,\r\n', off)).toEqual(['a', '', 'b', '']);
  });

  it('keeps a decomposed accent inside its word, and counts hostile values plainly', async () => {
    expect(await extractValues('naïve café', opts({ split: 'words' }))).toEqual(['naïve', 'café']);
    const counted = countValues(['__proto__', 'constructor', '__proto__'], opts());
    expect(counted.entries.map((entry) => [entry.value, entry.count])).toEqual([
      ['__proto__', 2],
      ['constructor', 1],
    ]);
  });

  it('finds words in any script, keeping contractions and hyphens', async () => {
    const text = "Don't stop—the e-mail said naïve 日本語 😀 2026, café's.";
    expect(await extractValues(text, opts({ split: 'words' }))).toEqual([
      "Don't",
      'stop',
      'the',
      'e-mail',
      'said',
      'naïve',
      '日本語',
      '2026',
      "café's",
    ]);
  });

  it('reads a CSV column, quoted cells included', async () => {
    const csv = 'id,city\n1,"Oslo, NO"\n2,Lima\n3,"Oslo, NO"';
    expect(await extractValues(csv, opts({ split: 'column', column: 'city' }))).toEqual([
      'Oslo, NO',
      'Lima',
      'Oslo, NO',
    ]);
    await expect(extractValues(csv, opts({ split: 'column', column: 'zip' }))).rejects.toThrow(
      'There is no column called “zip”.',
    );
  });
});

describe('countValues', () => {
  it('sorts by count, then naturally by value', () => {
    expect(pairs(['b', 'a', 'item 10', 'item 9', 'b', 'a', 'c'])).toEqual([
      ['a', 2],
      ['b', 2],
      ['c', 1],
      ['item 9', 1],
      ['item 10', 1],
    ]);
  });

  it('sorts A to Z on request', () => {
    expect(pairs(['b', 'a', 'b'], { sort: 'value' })).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('ignores case when asked, keeping the first spelling', () => {
    expect(pairs(['Lisbon', 'lisbon', 'LISBON', 'Oslo'], { ignoreCase: true })).toEqual([
      ['Lisbon', 3],
      ['Oslo', 1],
    ]);
    expect(pairs(['Ä', 'ä'])).toHaveLength(2);
  });

  it('counts a value called __proto__ like any other', () => {
    expect(pairs(['__proto__', 'constructor', '__proto__'])).toEqual([
      ['__proto__', 2],
      ['constructor', 1],
    ]);
  });
});

describe('inspectFrequencies', () => {
  it('reports the sample with shares that add up', async () => {
    const readout = await inspectFrequencies(s.sample, opts());
    expect(readout.summary?.text).toBe('13 values counted, 6 different.');
    const rows = table(readout.sections).rows;
    expect(rows[0]).toEqual(['Lisbon', '4', '30.77%', '30.77%']);
    expect(rows.at(-1)?.[3]).toBe('100%');
  });

  it('caps the table for a very long list and still counts everything', async () => {
    const text = Array.from({ length: 200_000 }, (_, i) => `v${i % 2000}`).join('\n');
    const readout = await inspectFrequencies(text, opts());
    expect(readout.summary?.text).toBe('200,000 values counted, 2,000 different.');
    expect(table(readout.sections).rows).toHaveLength(SHOWN_ROWS);
    const code = readout.sections.find((section) => section.kind === 'code');
    expect(code && code.kind === 'code' ? code.text.split('\n') : []).toHaveLength(2001);
  });

  it('refuses input with nothing to count', async () => {
    await expect(inspectFrequencies('\n \n', opts())).rejects.toThrow(s.noValues);
    await expect(inspectFrequencies('— …', opts({ split: 'words' }))).rejects.toThrow(s.noValues);
  });
});
