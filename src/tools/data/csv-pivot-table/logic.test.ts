import { describe, expect, it } from 'vitest';
import { formatFigure, MAX_PIVOT_COLUMNS, pivot, readNumber } from './logic';
import type { Options } from './options';
import meta from './meta';
import { s } from './strings';

const base: Options = {
  rows: '',
  columns: '',
  values: '',
  aggregate: 'sum',
  totals: true,
  output: 'csv',
  delimiter: 'auto',
  header: true,
};
const run = (csv: string, options: Partial<Options> = {}) => pivot(csv, { ...base, ...options });

describe('readNumber and formatFigure', () => {
  it('reads the number shapes people type', () => {
    expect(readNumber('42')).toBe(42);
    expect(readNumber(' -1.5e3 ')).toBe(-1500);
    expect(readNumber('1,440.50')).toBe(1440.5);
    expect(readNumber('$12')).toBe(12);
    expect(readNumber('−€3')).toBe(-3);
    expect(readNumber('.5')).toBe(0.5);
    expect(readNumber('')).toBeNull();
    expect(readNumber('n/a')).toBeNaN();
    expect(readNumber('1,44')).toBeNaN();
  });
  it('writes figures without float noise', () => {
    expect(formatFigure(0.1 + 0.2)).toBe('0.3');
    expect(formatFigure(1e21)).toBe('1e+21');
    expect(formatFigure(-0.000001)).toBe('-0.000001');
  });
});

describe('pivot', () => {
  it('sums the sample by the first column and the last numeric column by default', async () => {
    const result = await run(s.sample);
    expect(result.output).toBe(
      'Region,Sum of Revenue\nEast,720\nNorth,5445\nSouth,6396\nTotal,12561\n',
    );
    expect(result.summary).toBe('3 groups: Sum of Revenue.');
    expect(result.warnings).toEqual([]);
  });

  it('crosses rows with columns and adds both totals', async () => {
    const result = await run(s.sample, { rows: 'Region', columns: 'Quarter', values: 'Revenue' });
    expect(result.output).toBe(
      'Region,Q1,Q2,Total\nEast,,720,720\nNorth,2640,2805,5445\nSouth,3090,3306,6396\nTotal,5730,6831,12561\n',
    );
    expect(result.summary).toBe('3 groups by 2 columns: Sum of Revenue.');
  });

  it('computes count, average, min and max, with totals over the raw values', async () => {
    const opts = { rows: 'Region', columns: 'Quarter', values: 'Units' } as const;
    expect((await run(s.sample, { ...opts, aggregate: 'count' })).output).toBe(
      'Region,Q1,Q2,Total\nEast,,1,1\nNorth,2,2,4\nSouth,2,2,4\nTotal,4,5,9\n',
    );
    expect((await run(s.sample, { ...opts, aggregate: 'average', totals: false })).output).toBe(
      'Region,Q1,Q2\nEast,,60\nNorth,100,107.5\nSouth,112.5,119\n',
    );
    // The overall average is of all units (938 / 9), not an average of averages.
    expect((await run(s.sample, { ...opts, aggregate: 'average' })).table.rows.at(-1)).toEqual([
      'Total',
      '106.25',
      '102.6',
      formatFigure(938 / 9),
    ]);
    expect((await run(s.sample, { ...opts, aggregate: 'min' })).table.rows.at(-1)).toEqual([
      'Total',
      '80',
      '60',
      '60',
    ]);
    expect((await run(s.sample, { ...opts, aggregate: 'max' })).table.rows.at(-1)).toEqual([
      'Total',
      '130',
      '150',
      '150',
    ]);
  });

  it('counts rows when asked for a count without a value column', async () => {
    expect((await run(s.sample, { aggregate: 'count', columns: 'Product' })).output).toBe(
      'Region,Coffee,Tea,Total\nEast,1,1,2\nNorth,2,2,4\nSouth,2,2,4\nTotal,5,5,10\n',
    );
  });

  it('groups by several row columns, sorting numbers naturally and blanks last', async () => {
    const csv = 'team,size,score\nb,10,1\na,9,2\na,10,3\n,2,4\na,9,0.1\n';
    expect((await run(csv, { rows: 'team, size', values: 'score' })).output).toBe(
      'team,size,Sum of score\na,9,2.1\na,10,3\nb,10,1\n(blank),2,4\nTotal,,10.1\n',
    );
  });

  it('writes Markdown and text tables with figures aligned right', async () => {
    const md = (await run('k,v\nZoë,1\n李,22\n', { output: 'markdown', totals: false })).output;
    expect(md).toBe(
      '| k   | Sum of v |\n| --- | -------: |\n| Zoë |        1 |\n| 李  |       22 |\n',
    );
    const text = (await run('k,v\na,1\n', { output: 'text', totals: false })).output;
    expect(text).toBe(
      '+---+----------+\n| k | Sum of v |\n+---+----------+\n| a |        1 |\n+---+----------+\n',
    );
    expect((await run('k\tv\na\t1\n', { output: 'tsv' })).output).toBe(
      'k\tSum of v\na\t1\nTotal\t1\n',
    );
  });

  it('skips text in the value column and says so', async () => {
    const result = await run('k,v\na,1\na,n/a\nb,2\n', { values: 'v' });
    expect(result.output).toBe('k,Sum of v\na,1\nb,2\nTotal,3\n');
    expect(result.warnings).toEqual([s.skipped(1, 'v')]);
  });

  it('falls back to counting when no column holds numbers', async () => {
    const result = await run('name,city\nAda,Paris\nBo,Paris\n', { rows: 'city' });
    expect(result.output).toBe('city,Count of rows\nParis,2\nTotal,2\n');
    expect(result.warnings).toEqual([s.noNumericColumn]);
  });

  it('works without a header row, by column number, and keeps __proto__ groups', async () => {
    const result = await run('__proto__,5\nx,1\n__proto__,2\n', {
      header: false,
      rows: '#1',
      values: '#2',
    });
    expect(result.output).toBe('column_1,Sum of column_2\n__proto__,7\nx,1\nTotal,8\n');
  });

  it('handles many rows quickly', async () => {
    const lines = ['g,n', ...Array.from({ length: 100000 }, (_, i) => `g${i % 50},${i}`)];
    const result = await run(lines.join('\n'));
    expect(result.table.rows.at(-1)).toEqual(['Total', String((99999 * 100000) / 2)]);
    expect(result.table.rows).toHaveLength(51);
  });

  it('reports every error in words', async () => {
    await expect(run('a,b\n')).rejects.toThrow(s.noRows);
    await expect(run('a,b\n1,2', { rows: 'zzz' })).rejects.toThrow(
      'There is no column called “zzz”.',
    );
    await expect(run('a,b\n1,x', { values: 'b' })).rejects.toThrow(s.noNumbers('b'));
    await expect(run('a,b\n1,2', { rows: 'a', values: 'a' })).rejects.toThrow(s.sameColumn('a'));
    const wide = ['k,c,v', ...Array.from({ length: MAX_PIVOT_COLUMNS + 1 }, (_, i) => `a,${i},1`)];
    await expect(run(wide.join('\n'), { columns: 'c' })).rejects.toThrow(
      'more than 1,000 different values',
    );
    await expect(run('   ')).rejects.toThrow('There is no CSV to read.');
  });
});

describe('search-result copy', () => {
  it('has a page title of 30 to 65 characters and a description of 100 to 160', () => {
    // The page title is the tool's title plus " · " and the site's name, eleven characters.
    expect(meta.title.length + 11).toBeGreaterThanOrEqual(30);
    expect(meta.title.length + 11).toBeLessThanOrEqual(65);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
  });
});
