import { describe, expect, it } from 'vitest';
import {
  histogram,
  parseTable,
  profileColumns,
  quantile,
  readDate,
  readNumber,
  type ProfileOptions,
  type Table,
} from './index';

const options: ProfileOptions = { bins: 4, missingTokens: true, topValues: 3, maxOutliers: 5 };

async function profile(csv: string, extra: Partial<ProfileOptions> = {}, header = true) {
  const table = await parseTable(csv, { delimiter: 'auto', header });
  return { table, columns: profileColumns(table, { ...options, ...extra }) };
}

describe('parseTable', () => {
  it('reads a header, rows and the delimiter', async () => {
    const table = await parseTable('a;b\n1;2\n3;4\n', { delimiter: 'auto', header: true });
    expect(table).toEqual({
      headers: ['a', 'b'],
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
      columns: 2,
      delimiter: 'semicolon',
      ragged: 0,
    });
  });

  it('honours a chosen delimiter, strips a byte order mark and handles quoted fields', async () => {
    const table = await parseTable('﻿name\tnote\n"Ann"\t"a\tb, ""c"""\n', {
      delimiter: 'tab',
      header: true,
    });
    expect(table.headers).toEqual(['name', 'note']);
    expect(table.rows).toEqual([['Ann', 'a\tb, "c"']]);
  });

  it('makes blank and repeated header names unique, including __proto__', async () => {
    const table = await parseTable('x,x,,__proto__\n1,2,3,4', { delimiter: 'comma', header: true });
    expect(table.headers).toEqual(['x', 'x_2', 'column_3', '__proto__']);
  });

  it('counts ragged rows, and without a header uses the widest row', async () => {
    const withHeader = await parseTable('a,b\n1\n1,2,3\n1,2', { delimiter: 'auto', header: true });
    expect(withHeader.ragged).toBe(2);
    const noHeader = await parseTable('1\n1,2,3', { delimiter: 'comma', header: false });
    expect(noHeader).toMatchObject({ headers: null, columns: 3, ragged: 1 });
    expect(noHeader.rows).toHaveLength(2);
  });

  it('refuses empty input and broken quoting', async () => {
    await expect(parseTable('', { delimiter: 'auto', header: true })).rejects.toThrow(
      'There is no CSV to read.',
    );
    await expect(parseTable('  \n\n', { delimiter: 'auto', header: true })).rejects.toThrow(
      'There is no CSV to read.',
    );
    await expect(parseTable('a,b\n"open,1', { delimiter: 'auto', header: true })).rejects.toThrow(
      'This CSV has a quoting problem.',
    );
  });
});

describe('readNumber and readDate', () => {
  it('reads plain and scientific numbers only', () => {
    expect(readNumber('42')).toBe(42);
    expect(readNumber('-3.5')).toBe(-3.5);
    expect(readNumber('+.5')).toBe(0.5);
    expect(readNumber('1e3')).toBe(1000);
    expect(readNumber('1,234')).toBeNull();
    expect(readNumber('0x10')).toBeNull();
    expect(readNumber('1e400')).toBeNull();
    expect(readNumber('')).toBeNull();
    expect(readNumber('Infinity')).toBeNull();
  });

  it('reads ISO dates, with times and offsets, and rejects impossible ones', () => {
    expect(readDate('2024-02-29')).toBe(Date.UTC(2024, 1, 29));
    expect(readDate('2023-02-29')).toBeNull();
    expect(readDate('1900-02-29')).toBeNull();
    expect(readDate('2000-02-29')).toBe(Date.UTC(2000, 1, 29));
    expect(readDate('2024-04-31')).toBeNull();
    expect(readDate('2024-13-01')).toBeNull();
    expect(readDate('2024-01-01T10:30:00Z')).toBe(Date.UTC(2024, 0, 1, 10, 30));
    expect(readDate('2024-01-01T10:30:00+02:00')).toBe(Date.UTC(2024, 0, 1, 8, 30));
    expect(readDate('2024-01-01 10:30:15.25')).toBe(Date.UTC(2024, 0, 1, 10, 30, 15, 250));
    expect(readDate('2024-01-01T24:00')).toBeNull();
    expect(readDate('0050-06-01')).toBe(new Date('0050-06-01T00:00:00Z').getTime());
    expect(readDate('01/02/2024')).toBeNull();
  });
});

describe('quantile and histogram', () => {
  it('interpolates like a spreadsheet QUARTILE.INC', () => {
    const sorted = [1, 2, 3, 4];
    expect(quantile(sorted, 0.25)).toBe(1.75);
    expect(quantile(sorted, 0.5)).toBe(2.5);
    expect(quantile(sorted, 0.75)).toBe(3.25);
    expect(quantile([7], 0.5)).toBe(7);
    expect(quantile([], 0.5)).toBeNaN();
  });

  it('puts the maximum in the last bin and values on an edge in the upper bin', () => {
    expect(histogram([0, 1, 2, 3, 4], 0, 4, 4)).toEqual([
      { from: 0, to: 1, count: 1 },
      { from: 1, to: 2, count: 1 },
      { from: 2, to: 3, count: 1 },
      { from: 3, to: 4, count: 2 },
    ]);
  });

  it('uses one bin when every value is the same, and clamps the bin count', () => {
    expect(histogram([5, 5], 5, 5, 10)).toEqual([{ from: 5, to: 5, count: 2 }]);
    expect(histogram([0, 1], 0, 1, 0)).toHaveLength(1);
    expect(histogram([0, 1], 0, 1, 1000)).toHaveLength(100);
    expect(histogram([], 0, 0, 5)).toEqual([]);
  });
});

describe('profileColumns', () => {
  it('profiles a number column against values worked out by hand', async () => {
    const { columns } = await profile('n\n2\n4\n4\n4\n5\n5\n7\n9\n');
    const [n] = columns;
    expect(n).toMatchObject({ name: 'n', type: 'number', count: 8, missing: 0, unique: 5 });
    expect(n?.minText).toBe('2');
    expect(n?.maxText).toBe('9');
    expect(n?.numeric?.mean).toBe(5);
    expect(n?.numeric?.median).toBe(4.5);
    // Sum of squared deviations is 32, so the sample variance is 32 / 7.
    expect(n?.numeric?.stdDev).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect(n?.numeric?.q1).toBe(4);
    expect(n?.numeric?.q3).toBe(5.5);
    expect(n?.numeric?.histogram.map((bin) => bin.count)).toEqual([1, 5, 1, 1]);
    expect(n?.numeric?.histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(8);
  });

  it('finds outliers outside the Tukey fences, in file order, with their rows', async () => {
    const { columns } = await profile('v\n10\n12\n11\n13\n12\n100\n11\n-50\n', { maxOutliers: 1 });
    const numeric = columns[0]?.numeric;
    expect(numeric?.lowerFence).toBeLessThan(10);
    expect(numeric?.upperFence).toBeLessThan(100);
    expect(numeric?.outlierCount).toBe(2);
    expect(numeric?.outliers).toEqual([{ row: 6, value: 100, text: '100' }]);
  });

  it('counts numbers by value for uniqueness and keeps min and max as written', async () => {
    const { columns } = await profile('x\n1\n1.0\n1e0\n-0.50\n');
    expect(columns[0]).toMatchObject({ type: 'number', unique: 2, minText: '-0.50', maxText: '1' });
  });

  it('recognises booleans regardless of case and dates in ISO form', async () => {
    const { columns } = await profile(
      'ok,when\nTRUE,2024-03-01\nfalse,2023-12-31T23:00:00-02:00\ntrue,2024-01-01\n',
    );
    expect(columns[0]).toMatchObject({ type: 'boolean', unique: 2 });
    expect(columns[0]?.top).toEqual([
      { value: 'true', count: 2 },
      { value: 'false', count: 1 },
    ]);
    // The -02:00 time is 2024-01-01T01:00Z, which is after midnight on 2024-01-01.
    expect(columns[1]).toMatchObject({
      type: 'date',
      minText: '2024-01-01',
      maxText: '2024-03-01',
    });
  });

  it('counts blanks, missing cells and NA-style words as missing, unless told not to', async () => {
    const csv = 'a,b\n1,x\n,NA\nN/A,null\n4\n';
    const on = await profile(csv);
    expect(on.columns[0]).toMatchObject({ type: 'number', count: 2, missing: 2 });
    expect(on.columns[1]).toMatchObject({ type: 'text', count: 1, missing: 3 });
    const off = await profile(csv, { missingTokens: false });
    expect(off.columns[0]).toMatchObject({ type: 'text', count: 3, missing: 1 });
    expect(off.columns[1]).toMatchObject({ count: 3, missing: 1 });
  });

  it('reports an empty column and a header with no data rows', async () => {
    const { columns } = await profile('a,b\n1,\n2,  \n');
    expect(columns[1]).toMatchObject({ type: 'empty', count: 0, missing: 2, top: [] });
    expect(columns[1]?.numeric).toBeNull();
    const headerOnly = await profile('a,b\n');
    expect(headerOnly.table.rows).toHaveLength(0);
    expect(headerOnly.columns[0]).toMatchObject({ type: 'empty', count: 0 });
  });

  it('measures text in characters as a reader counts them, and ranks frequent values', async () => {
    const { columns } = await profile('word\ncafé\n👍🏽\nこんにちは\ncafé\n', { topValues: 1 });
    expect(columns[0]).toMatchObject({ type: 'text', unique: 3, length: { min: 1, max: 5 } });
    expect(columns[0]?.top).toEqual([{ value: 'café', count: 2 }]);
  });

  it('treats a mostly numeric column with one word as text', async () => {
    const { columns } = await profile('x\n1\n2\nthree\n');
    expect(columns[0]?.type).toBe('text');
    expect(columns[0]?.numeric).toBeNull();
  });

  it('names columns only when there is a header', async () => {
    const { columns } = await profile('1,2\n3,4', {}, false);
    expect(columns.map((column) => column.name)).toEqual([null, null]);
    expect(columns[0]?.count).toBe(2);
  });

  it('stays accurate on large values and handles a large table quickly', () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => [String(1e9 + (i % 2)), `k${i % 7}`]);
    const table: Table = { headers: ['n', 'k'], rows, columns: 2, delimiter: 'comma', ragged: 0 };
    const started = Date.now();
    const [n, k] = profileColumns(table, options);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(n?.numeric?.mean).toBeCloseTo(1e9 + 0.5, 6);
    expect(n?.numeric?.stdDev).toBeCloseTo(0.5, 4);
    expect(k?.unique).toBe(7);
    expect(n?.numeric?.outlierCount).toBe(0);
  });

  it('stays finite and correct when values span more than the largest double', async () => {
    expect(quantile([-1e308, 1e308], 0.5)).toBe(0);
    expect(quantile([-1e308, 1e308], 0)).toBe(-1e308);
    const bins = histogram([-1e308, 0, 1e308], -1e308, 1e308, 2);
    expect(bins.map((bin) => bin.count)).toEqual([1, 2]);
    const { columns } = await profile('n\n-1e308\n1e308\n-1e200\n1e200');
    const numeric = columns[0]?.numeric;
    expect(numeric?.mean).toBe(0);
    expect(numeric?.median).toBe(0);
    expect(numeric?.stdDev).toBeCloseTo(Math.sqrt(2 / 3) * 1e308, -300);
    expect(numeric?.histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(4);
  });

  it('validates ISO date fractional seconds and compact timezone offsets accurately', () => {
    expect(readDate('2024-01-01T10:30:00+0200')).toBe(Date.UTC(2024, 0, 1, 8, 30));
    expect(readDate('2024-01-01T10:30:00.123456789Z')).toBe(Date.UTC(2024, 0, 1, 10, 30, 0, 123));
    expect(readDate('2024-01-01T10:30:00.1234567890Z')).toBeNull();
    expect(readDate('2024-01-01T10:30:00.')).toBeNull();
    expect(readDate('2024-01-01T10:30+24:00')).toBeNull();
    expect(readDate('2024-01-01T10:30+02:60')).toBeNull();
    expect(readDate('2024-02-30')).toBeNull();
    expect(readDate('2024-00-10')).toBeNull();
    expect(readDate('2024-01-00')).toBeNull();
  });

  it('preserves first-seen tie-breaking in topValues on high-cardinality columns', () => {
    const rows: string[][] = [
      ['alpha'],
      ['beta'],
      ['gamma'],
      ['beta'],
      ['delta'],
      ['gamma'],
      ['alpha'],
      ...Array.from({ length: 10_000 }, (_, i) => [`id_${i}`]),
      ['top'],
      ['top'],
      ['top'],
    ];
    const table: Table = { headers: ['id'], rows, columns: 1, delimiter: 'comma', ragged: 0 };
    const [col] = profileColumns(table, { ...options, topValues: 3 });
    expect(col?.unique).toBe(10_005);
    expect(col?.top).toEqual([
      { value: 'top', count: 3 },
      { value: 'alpha', count: 2 },
      { value: 'beta', count: 2 },
    ]);
  });
});
