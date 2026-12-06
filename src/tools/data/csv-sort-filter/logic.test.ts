import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { parseConditions, parseSort, sortFilter, type SortFilterOptions } from './logic';

const base: SortFilterOptions = {
  sort: '',
  filters: '',
  match: 'all',
  caseSensitive: false,
  delimiter: 'auto',
  header: true,
};

const run = (csv: string, options: Partial<SortFilterOptions> = {}) =>
  sortFilter(csv, { ...base, ...options });

const orders = [
  'id,city,total,tag',
  '1,Lisbon,128.40,b',
  '2,Osaka,59,',
  '3,Oslo,240.15,a',
  '4,lisbon,9.5,c',
  '5,Accra,310,a',
].join('\n');

const ids = (output: string) =>
  output
    .split('\n')
    .slice(1)
    .map((line) => line.split(',')[0]);

describe('sortFilter', () => {
  it('keeps every row unchanged with no sort and no conditions', async () => {
    const result = await run(orders);
    expect(result.output).toBe(orders);
    expect(result.summary).toBe('Kept 5 of 5 rows.');
  });

  it('sorts numbers by value, not as text (a known answer)', async () => {
    expect(ids((await run(orders, { sort: 'total' })).output)).toEqual(['4', '2', '1', '3', '5']);
    expect(ids((await run(orders, { sort: 'total desc' })).output)).toEqual([
      '5',
      '3',
      '1',
      '2',
      '4',
    ]);
  });

  it('sorts by several columns, stable, with empty cells last both ways', async () => {
    const result = await run(orders, { sort: 'tag, city DESC' });
    expect(ids(result.output)).toEqual(['3', '5', '1', '4', '2']);
    expect(result.summary).toBe('Kept 5 of 5 rows. Sorted by 2 columns.');
    expect(ids((await run(orders, { sort: 'tag desc' })).output).at(-1)).toBe('2');
  });

  it('sorts text naturally and ignores case unless asked', async () => {
    const csv = 'v\nitem 10\nItem 9\nitem 1';
    expect((await run(csv, { sort: 'v' })).output).toBe('v\nitem 1\nItem 9\nitem 10');
  });

  it('filters with every operator', async () => {
    const keep = async (filters: string, extra: Partial<SortFilterOptions> = {}) =>
      ids((await run(orders, { filters, ...extra })).output);
    expect(await keep('total >= 128.4')).toEqual(['1', '3', '5']);
    expect(await keep('total > 128.4')).toEqual(['3', '5']);
    expect(await keep('total < 59')).toEqual(['4']);
    expect(await keep('total <= 59')).toEqual(['2', '4']);
    expect(await keep('total = 59.0')).toEqual(['2']);
    expect(await keep('city != lisbon')).toEqual(['2', '3', '5']);
    expect(await keep('city <> lisbon', { caseSensitive: true })).toEqual(['1', '2', '3', '5']);
    expect(await keep('city contains OS')).toEqual(['2', '3']);
    expect(await keep('city not contains os')).toEqual(['1', '4', '5']);
    expect(await keep('city !contains os')).toEqual(['1', '4', '5']);
    expect(await keep('city starts with li')).toEqual(['1', '4']);
    expect(await keep('city ends with A')).toEqual(['2', '5']);
    expect(await keep('tag is empty')).toEqual(['2']);
    expect(await keep('tag is not empty')).toEqual(['1', '3', '4', '5']);
    expect(await keep('tag = ')).toEqual(['2']);
  });

  it('combines conditions with all or any', async () => {
    const filters = 'tag = a\ntotal > 300';
    expect(ids((await run(orders, { filters })).output)).toEqual(['5']);
    expect(ids((await run(orders, { filters, match: 'any' })).output)).toEqual(['3', '5']);
  });

  it('filters then sorts', async () => {
    const result = await run(orders, { filters: 'city contains lisbon', sort: 'total' });
    expect(ids(result.output)).toEqual(['4', '1']);
    expect(result.summary).toBe('Kept 2 of 5 rows. Sorted by 1 column.');
  });

  it('never lets text pass a numeric comparison', async () => {
    const csv = 'v\n5\nn/a\n\n20';
    expect((await run(csv, { filters: 'v > 3' })).output).toBe('v\n5\n20');
  });

  it('compares text with < and > when the value is text', async () => {
    const csv = 'name\nAda\nzoë\nMei';
    expect((await run(csv, { filters: 'name < n' })).output).toBe('name\nAda\nMei');
  });

  it('compares long integer ids exactly, past the precision of a float', async () => {
    const csv = 'id\n9007199254740993\n9007199254740992\n9007199254740994';
    expect((await run(csv, { filters: 'id = 9007199254740993' })).output).toBe(
      'id\n9007199254740993',
    );
    expect((await run(csv, { filters: 'id > 9007199254740992' })).output).toBe(
      'id\n9007199254740993\n9007199254740994',
    );
    expect((await run(csv, { sort: 'id' })).output).toBe(
      'id\n9007199254740992\n9007199254740993\n9007199254740994',
    );
  });

  it('keeps the header and the delimiter when nothing matches', async () => {
    expect((await run('a;b\n1;2', { filters: 'a > 5' })).output).toBe('a;b');
  });

  it('works by position without a header, with Unicode values', async () => {
    const result = await run('東京,3\nZoë,1', { header: false, sort: '#2' });
    expect(result.output).toBe('Zoë,1\n東京,3');
  });

  it('handles a large file', async () => {
    const csv = ['n', ...Array.from({ length: 60000 }, (_, i) => String((i * 7919) % 60000))].join(
      '\n',
    );
    const result = await run(csv, { sort: 'n desc', filters: 'n >= 30000' });
    expect(result.kept).toBe(30000);
    expect(result.output.split('\n')[1]).toBe('59999');
  });
});

describe('parseConditions', () => {
  const headers = ['total', 'total tax', 'City, state', '__proto__'];

  it('picks the longest column name and reads quoted names and values', () => {
    expect(parseConditions('total tax>5', headers)).toEqual([
      { column: 1, operator: 'gt', value: '5' },
    ]);
    expect(parseConditions('"City, state" = "New York"', headers)).toEqual([
      { column: 2, operator: 'eq', value: 'New York' },
    ]);
    expect(parseConditions('#1 >= 2\n\n__proto__ is empty', headers)).toEqual([
      { column: 0, operator: 'ge', value: '2' },
      { column: 3, operator: 'empty', value: '' },
    ]);
  });

  it('explains a bad line', () => {
    expect(() => parseConditions('total ~ 5', headers)).toThrow(
      'Line 1 of the conditions, “total ~ 5”, has no operator this tool knows.',
    );
    expect(() => parseConditions('\ntotal >', headers)).toThrow(
      'Line 2 of the conditions needs a value after “>”.',
    );
    expect(() => parseConditions('total containsx', headers)).toThrow(ToolError);
    try {
      parseConditions('price > 5', headers);
      expect.unreachable();
    } catch (error) {
      expect((error as ToolError).message).toBe(
        'Line 1 of the conditions: There is no column called “price”.',
      );
    }
  });
});

describe('parseSort', () => {
  it('reads directions and prefers a real column called "… desc"', () => {
    expect(parseSort('a ASC, b descending', ['a', 'b'])).toEqual([
      { column: 0, descending: false },
      { column: 1, descending: true },
    ]);
    expect(parseSort('size desc', ['size desc', 'size'])).toEqual([
      { column: 0, descending: false },
    ]);
  });
});
